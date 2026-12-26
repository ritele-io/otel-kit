const { trace } = require("@opentelemetry/api");
const app = require("fastify")();

app.get("/readyz", async () => "ok");
app.get("/health/claims", async () => "ok");
app.get("/slow", async () => new Promise((resolve) => setTimeout(resolve, 1500, "done")));
if (process.env.DRAIN) process[process.env.DRAIN]("SIGTERM", () => app.close().then(() => process.exit(0)));
app.get("/orders/:id", async () => trace.getTracer("app").startActiveSpan("price.order", async (span) => {
  span.end();
  return { ok: true };
}));
app.listen({ port: Number(process.env.PORT), host: "127.0.0.1" }).then(() => console.log("LISTENING"));
