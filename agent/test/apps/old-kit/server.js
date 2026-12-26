const express = require("express");
const { trace } = require("@opentelemetry/api");

const app = express();

app.get("/orders/:id", (_request, response) => {
  trace.getTracer("app").startSpan("price.order").end();
  response.json({ ok: true });
});
app.listen(Number(process.env.PORT), process.env.HOST ?? "127.0.0.1", () => console.log("LISTENING"));
