import { spawn } from "node:child_process";
import { cpSync } from "node:fs";
import { createServer, get } from "node:http";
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

// one connection per request: fetch keeps them open, and a draining server waits for that
const read = (url) =>
  new Promise((resolve) =>
    get(url, { agent: false }, async (response) => {
      let body = "";
      for await (const chunk of response) body += chunk;
      resolve(body);
    }).on("error", () => resolve("cut off"))
  );

async function collect(app, { env = {}, command = [node, "server.js"], paths = ["/orders/7?email=a@b.co"], inFlight } = {}) {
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
  let pending;
  const timer = setTimeout(() => process.kill(-child.pid, "SIGKILL"), CASE_TIMEOUT_MILLIS);
  const exited = new Promise((resolve) => child.on("close", resolve));
  const listening = new Promise((resolve) => {
    const append = (chunk) => (output += chunk).includes("LISTENING") && resolve(true);
    child.stdout.on("data", append);
    child.stderr.on("data", append);
    exited.then(() => resolve(false));
  });
  const served = await listening;

  if (served) {
    for (const path of paths) await read(`http://127.0.0.1:${port}${path}`);
    if (inFlight) {
      pending = read(`http://127.0.0.1:${port}${inFlight}`);
      await new Promise((resolve) => setTimeout(resolve, 300));
    }
    process.kill(child.pid, "SIGTERM");
  }

  const code = await exited;
  clearTimeout(timer);
  sink.closeAllConnections();
  sink.close();

  return { served, code, inFlight: await pending, output, spans, metrics, instances: instances.size, servers: spans.filter((span) => span.kind === 2) };
}

const agentLines = (result) => result.output.split("\n").filter((line) => line.startsWith("ritele-agent:"));
const starts = (result) => agentLines(result).filter((line) => line.includes("started for")).length;
const named = { OTEL_SERVICE_NAME: "orders", OTEL_RESOURCE_ATTRIBUTES: "ritele.domain=shop,service.instance.id=pod-1" };

const cases = {
  "fastify 5, untouched": async () => {
    const r = await collect("fastify5", { env: named, paths: ["/readyz", "/health/claims", "/orders/7?email=a@b.co"] });
    const order = r.servers.find((span) => span.attributes["url.path"]?.startsWith("/orders"));
    const custom = r.spans.find((span) => span.name === "price.order");

    return {
      "serves": r.served,
      "leaves out the probe, not a route under /health": r.servers.length === 2,
      "names the route": order?.attributes["http.route"] === "/orders/:id",
      "takes the version from package.json": order?.resource["service.version"] === "2.3.4",
      "drops the query string": !JSON.stringify(r.spans).includes("a@b.co"),
      "takes the service name from the environment": r.servers[0]?.resource["service.name"] === "orders",
      "takes the domain from the environment": r.servers[0]?.resource["ritele.domain"] === "shop",
      "records the app's own span in the same trace": Boolean(custom) && custom.traceId === order?.traceId,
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
    const r = await collect("express-esm", { env: named });

    return {
      "one server span": r.servers.length === 1,
      "names the route": r.servers[0]?.attributes["http.route"] === "/orders/:id",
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
  "launched by a tool in node_modules": async () => {
    const plain = await collect("fastify5", { env: named, command: [node, "node_modules/launcher/bin.js"] });
    const kit = await collect("old-kit", { env: named, command: [node, "node_modules/launcher/bin.js"] });

    return {
      "reads the service's package, not the tool's": plain.servers[0]?.resource["service.version"] === "2.3.4",
      "sees the service's own tracer": starts(kit) === 0 && kit.output.includes("already depends on @omob/otel-kit"),
    };
  },
  "drains with process.once": async () => {
    const r = await collect("fastify5", { env: { ...named, DRAIN: "once" }, paths: ["/orders/7"], inFlight: "/slow" });

    return { "the request in flight completes": r.inFlight === "done", "the service exits by itself": r.code === 0 };
  },
  "no service name": async () => {
    const r = await collect("fastify5", { env: {} });

    return { "serves and says why it stays off": r.served && r.spans.length === 0 && r.output.includes("OTEL_SERVICE_NAME is not set") };
  },
  "no endpoint": async () => {
    const r = await collect("fastify5", { env: { ...named, OTEL_EXPORTER_OTLP_ENDPOINT: "" } });

    return { "serves and stays quiet": r.served && r.spans.length === 0 && r.output.includes("is not set") };
  },
  "switched off": async () => {
    const r = await collect("fastify5", { env: { ...named, RITELE_AGENT: "false" } });

    return { "serves and sends nothing": r.served && r.spans.length === 0 };
  },
};

for (const app of ["fastify5", "old-kit"]) cpSync(join(here, "launcher"), join(here, "apps", app, "node_modules/launcher"), { recursive: true });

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
