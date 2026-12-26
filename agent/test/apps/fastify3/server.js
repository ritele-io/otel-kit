const { trace } = require("@opentelemetry/api");
const app = require("fastify")();

app.get("/readyz", async () => "ok");
app.get("/orders/:id", async () => trace.getTracer("app").startActiveSpan("price.order", async (span) => {
  span.end();
  return { ok: true };
}));
app.listen(Number(process.env.PORT), process.env.HOST ?? "127.0.0.1").then(() => console.log("LISTENING"));
