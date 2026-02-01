import express from "express";
import { config } from "./config/env.js";
import webhookRouter from "./routes/webhook.js";

const app = express();

// Use raw body parsing for the webhook route so we can verify HMAC signatures.
// Do NOT use express.json() globally — it would break signature verification.
app.use(
  "/webhooks/linear",
  express.raw({ type: "application/json" })
);

// Health check
app.get("/health", (_req, res) => {
  res.status(200).json({ status: "ok", timestamp: new Date().toISOString() });
});

// Mount webhook routes
app.use(webhookRouter);

app.listen(config.port, () => {
  console.log(`Linear-Claude webhook server running on port ${config.port}`);
  console.log(`Webhook endpoint: POST /webhooks/linear`);
  console.log(`Health check: GET /health`);
});
