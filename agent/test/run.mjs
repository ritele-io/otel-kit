import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const register = join(here, "..", "register.js");
const node = process.env.AGENT_TEST_NODE ?? process.execPath;
const CASE_TIMEOUT_MILLIS = 30_000;

const attributesOf = (list = []) => Object.fromEntries(list.map(({ key, value }) => [key, Object.values(value)[0]]));

async function listen(server) {
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));

  return server.address().port;
}

async function freePort() {
  const server = createServer();
  const port = await listen(server);
  await new Promise((resolve) => server.close(resolve));

  return port;
}

async function collect(app, { env = {}, command = [node, "server.js"], paths = ["/orders/7?email=a@b.co"] } = {}) {
  const spans = [];
  const metrics = new Set();
  const instances = new Set();
  const sink = createServer(async (request, response) => {
    let body = "";
    for await (const chunk of request) body += chunk;
    response.setHeader("content-type", "application/json").end("{}");
    const payload = JSON.parse(body);
    for (const { resource, scopeSpans } of payload.resourceSpans ?? []) {
      const owner = attributesOf(resource.attributes);
      instances.add(owner["service.instance.id"]);
      for (const { scope, spans: list } of scopeSpans)
        for (const span of list) spans.push({ ...span, scope: scope.name, resource: owner, attributes: attributesOf(span.attributes) });
    }
    for (const { resource, scopeMetrics } of payload.resourceMetrics ?? []) {
      instances.add(attributesOf(resource.attributes)["service.instance.id"]);
      for (const { metrics: list } of scopeMetrics) for (const metric of list) metrics.add(metric.name);
    }
  });
  const sinkPort = await listen(sink);
  const port = await freePort();
  const child = spawn(command[0], command.slice(1), {
    cwd: join(here, "apps", app),
    detached: true,
    env: {
      PATH: `${dirname(node)}:${process.env.PATH}`,
      HOME: process.env.HOME,
      PORT: String(port),
      NODE_OPTIONS: `--require ${register}`,
      OTEL_EXPORTER_OTLP_ENDPOINT: `http://127.0.0.1:${sinkPort}`,
      OTEL_EXPORTER_OTLP_PROTOCOL: "http/json",
      ...env,
    },
  });
  let output = "";
  const timer = setTimeout(() => process.kill(-child.pid, "SIGKILL"), CASE_TIMEOUT_MILLIS);
  const exited = new Promise((resolve) => child.on("close", resolve));
  const listening = new Promise((resolve) => {
    const read = (chunk) => (output += chunk).includes("LISTENING") && resolve(true);
    child.stdout.on("data", read);
    child.stderr.on("data", read);
    exited.then(() => resolve(false));
  });
  const served = await listening;

  if (served) {
    for (const path of paths) await (await fetch(`http://127.0.0.1:${port}${path}`)).text();
    process.kill(child.pid, "SIGTERM");
  }

  await exited;
  clearTimeout(timer);
  sink.closeAllConnections();
  sink.close();

  return { served, output, spans, metrics, instances: instances.size, servers: spans.filter((span) => span.kind === 2) };
}

const agentLines = (result) => result.output.split("\n").filter((line) => line.startsWith("ritele-agent:"));
const starts = (result) => agentLines(result).filter((line) => line.includes("started for")).length;
const named = { OTEL_SERVICE_NAME: "orders", OTEL_RESOURCE_ATTRIBUTES: "ritele.domain=shop,service.instance.id=pod-1" };

const cases = {
  "fastify 5, untouched": async () => {
    const r = await collect("fastify5", { env: named, paths: ["/readyz", "/orders/7?email=a@b.co"] });
    const custom = r.spans.find((span) => span.name === "price.order");

    return {
      "serves": r.served,
      "one server span, probe left out": r.servers.length === 1,
      "names the route": r.servers[0]?.attributes["http.route"] === "/orders/:id",
      "drops the query string": !JSON.stringify(r.spans).includes("a@b.co"),
      "takes the service name from the environment": r.servers[0]?.resource["service.name"] === "orders",
      "takes the domain from the environment": r.servers[0]?.resource["ritele.domain"] === "shop",
      "records the app's own span in the same trace": Boolean(custom) && custom.traceId === r.servers[0]?.traceId,
      "sends request and CPU metrics": r.metrics.has("http.server.request.duration") && r.metrics.has("process.cpu.time"),
    };
  },
  "fastify 3, untouched": async () => {
    const r = await collect("fastify3", { env: named });

    return {
      "one server span": r.servers.length === 1,
      "names the route": r.servers[0]?.attributes["http.route"] === "/orders/:id",
      "records the app's own span": r.spans.some((span) => span.name === "price.order"),
    };
  },
  "express as ES modules": async () => {
    const r = await collect("express-esm");

    return {
      "one server span": r.servers.length === 1,
      "names the route": r.servers[0]?.attributes["http.route"] === "/orders/:id",
      "falls back to the package name": r.servers[0]?.resource["service.name"] === "express-esm-app",
    };
  },
  "started through npm": async () => {
    const r = await collect("fastify5", { env: named, command: ["npm", "run", "start"] });

    return { "starts once, not in npm": starts(r) === 1 && r.instances === 1, "one server span": r.servers.length === 1 };
  },
  "service with otel-kit 0.12": async () => {
    const r = await collect("old-kit", { env: named, command: ["npm", "run", "start"] });

    return {
      "agent stands down and says why": starts(r) === 0 && r.output.includes("already depends on @omob/otel-kit"),
      "one server span": r.servers.length === 1,
      "takes an injected name over the one in code": r.servers[0]?.resource["service.name"] === "orders",
    };
  },
  "service with otel-kit 0.12, no name injected": async () => {
    const r = await collect("old-kit", { command: ["npm", "run", "start"] });

    return { "keeps the name in code": r.servers[0]?.resource["service.name"] === "name-in-code" };
  },
  "otel-kit 0.12 with the agent forced on": async () => {
    const r = await collect("old-kit", { env: { ...named, RITELE_AGENT: "on" }, command: ["npm", "run", "start"] });

    return { "agent still stands down": starts(r) === 0 && r.output.includes("upgrade it"), "one server span": r.servers.length === 1 };
  },
  "otel-kit 0.14 with the agent on": async () => {
    const r = await collect("new-kit", { env: { ...named, RITELE_AGENT: "on" }, command: ["npm", "run", "start"] });

    return {
      "the kit yields": starts(r) === 1 && r.output.includes("left telemetry to the Ritele agent"),
      "one server span and one SDK": r.servers.length === 1 && r.instances === 1,
      "the app's own span is kept": r.spans.filter((span) => span.name === "price.order").length === 1,
    };
  },
  "no endpoint": async () => {
    const r = await collect("fastify5", { env: { OTEL_EXPORTER_OTLP_ENDPOINT: "" } });

    return { "serves and stays quiet": r.served && r.spans.length === 0 && r.output.includes("is not set") };
  },
  "switched off": async () => {
    const r = await collect("fastify5", { env: { RITELE_AGENT: "off" } });

    return { "serves and sends nothing": r.served && r.spans.length === 0 };
  },
};

const only = process.argv[2];
const chosen = Object.entries(cases).filter(([name]) => !only || name.includes(only));
const [major, minor] = (process.env.AGENT_TEST_NODE_VERSION ?? process.versions.node).split(".").map(Number);
let failed = 0;

if (major < 18 || (major === 18 && minor < 19)) {
  const r = await collect("fastify3");
  const ok = r.served && r.spans.length === 0 && r.output.includes("is older than");
  console.log(`${ok ? "ok  " : "FAIL"} old Node: the service runs untouched`);
  process.exit(ok ? 0 : 1);
}

await Promise.all(
  chosen.map(async ([name, run]) => {
    for (const [check, ok] of Object.entries(await run())) {
      failed += ok ? 0 : 1;
      console.log(`${ok ? "ok  " : "FAIL"} ${name}: ${check}`);
    }
  })
);
process.exit(failed ? 1 : 0);
