// Reads the map a Ritele drew from the cluster: node check.mjs <ritele url>
const [url] = process.argv.slice(2);
const DEADLINE_MILLIS = 35_000;

async function query(text) {
  const response = await fetch(`${url}/graphql`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ query: text }),
  });
  const { data, errors } = await response.json();
  if (errors) throw new Error(errors[0].message);

  return data;
}

const environment = "default";
const expected = [
  ["checkout calls ledger", (e) => e.includes("checkout -> ledger")],
  ["checkout publishes to Kafka", (e) => e.some((edge) => /^checkout -> kafka:.*orders$/.test(edge))],
  ["the worker consumes from Kafka", (e) => e.some((edge) => /^kafka:.*orders -> worker$/.test(edge))],
  ["the worker calls the service already on otel-kit, under its own name", (e) => e.includes("worker -> name-in-code")],
  ["the Deployment name made no second service", (_e, _names, nodes) => !nodes.some((node) => node.name === "legacy-deploy" && node.instrumented)],
  ["the annotation's domain arrived", (_e, _names, nodes) => nodes.find((node) => node.name === "checkout")?.domain === "shop"],
];
const window = () => `from: "${new Date(Date.now() - 1_800_000).toISOString()}", to: "${new Date().toISOString()}"`;

async function traceChecks() {
  const { traces } = await query(`{ traces(env: "${environment}", ${window()}, service: "checkout", limit: 20) { traces { traceId } } }`);
  const spans = [];
  for (const { traceId } of traces.traces) {
    const { trace } = await query(`{ trace(env: "${environment}", traceId: "${traceId}") { spans { service name attributes } } }`);
    spans.push(trace.spans);
  }

  return [
    ["one trace runs from checkout through Kafka to the service after it", spans.some((list) => ["checkout", "worker", "name-in-code"].every((service) => list.some((span) => span.service === service)))],
    ["no Kafka message key is stored", spans.length > 0 && !JSON.stringify(spans).includes("08030000000")],
    ["routes are named", spans.flat().some((span) => span.attributes["http.route"] === "/checkout/:id")],
  ];
}

const started = Date.now();
let results = [];
let edges = [];

do {
  await new Promise((resolve) => setTimeout(resolve, 3_000));
  const { graph } = await query(`{ graph(env: "${environment}") { nodes { name kind domain version instrumented } edges { from { name } to { name } } } }`);
  edges = graph.edges.map(({ from, to }) => `${from.name} -> ${to.name}`);
  const names = graph.nodes.map((node) => node.name);
  results = expected.map(([label, test]) => [label, test(edges, names, graph.nodes)]);
} while (results.some(([, ok]) => !ok) && Date.now() - started < DEADLINE_MILLIS);

results.push(...(await traceChecks()));
for (const [label, ok] of results) console.log(`${ok ? "ok  " : "FAIL"} ${label}`);
console.log(edges.sort().join("\n"));
process.exit(results.every(([, ok]) => ok) ? 0 : 1);
