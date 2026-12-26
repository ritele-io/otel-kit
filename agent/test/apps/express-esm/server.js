import express from "express";

const app = express();

app.get("/orders/:id", (_request, response) => response.json({ ok: true }));
app.listen(Number(process.env.PORT), "127.0.0.1", () => console.log("LISTENING"));
