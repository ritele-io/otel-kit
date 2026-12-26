const { Kafka } = require("kafkajs");
const app = require("fastify")();
const producer = new Kafka({ brokers: ["kafka:9092"], retry: { retries: 30 } }).producer();

app.get("/readyz", async () => "ok");
app.get("/checkout/:id", async (request) => {
  const ledger = await fetch(`http://ledger:3000/orders/${request.params.id}`);
  await producer.send({ topic: "orders", messages: [{ key: "08030000000", value: request.params.id }] });

  return { ledger: ledger.status };
});
producer.connect().then(() => app.listen({ port: 3000, host: "0.0.0.0" }));
