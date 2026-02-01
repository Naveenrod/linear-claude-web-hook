import { readFileSync } from "fs";
import { resolve } from "path";

// Manually parse .env to avoid dotenv v17 auto-injection conflicts
const envPath = resolve(process.cwd(), ".env");
try {
  const envContent = readFileSync(envPath, "utf-8");
  for (const line of envContent.split("\n")) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eqIndex = trimmed.indexOf("=");
    if (eqIndex === -1) continue;
    const key = trimmed.slice(0, eqIndex);
    const value = trimmed.slice(eqIndex + 1);
    if (!process.env[key]) {
      process.env[key] = value;
    }
  }
} catch {
  // .env file not found — rely on environment variables (e.g. Docker)
}

function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value;
}

export const config = {
  linearApiKey: requireEnv("LINEAR_API_KEY"),
  linearWebhookSecret: requireEnv("LINEAR_WEBHOOK_SECRET"),
  linearBotUserId: requireEnv("LINEAR_BOT_USER_ID"),
  anthropicApiKey: requireEnv("ANTHROPIC_API_KEY"),
  port: parseInt(process.env.PORT || "3000", 10),
} as const;
