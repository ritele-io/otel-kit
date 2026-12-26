const { Kafka } = require("kafkajs");
const consumer = new Kafka({ brokers: ["kafka:9092"], retry: { retries: 30 } }).consumer({ groupId: "worker" });

(async () => {
  await consumer.connect();
  await consumer.subscribe({ topic: "orders", fromBeginning: true });
  await consumer.run({
    eachMessage: async ({ message }) => {
      await fetch(`http://legacy-deploy:3000/orders/${message.value}`);
      console.log("CONSUMED", message.value.toString());
    },
  });
})();
