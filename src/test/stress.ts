import crypto from "crypto";

const BASE_URL = process.env.TEST_URL || "http://localhost:3000";
const WEBHOOK_SECRET = process.env.LINEAR_WEBHOOK_SECRET || "test-secret";
const BOT_USER_ID = process.env.LINEAR_BOT_USER_ID || "bot-user-id-123";

// --- Payload builders ---

function makeCommentPayload(overrides: Record<string, any> = {}) {
  const base = {
    action: "create",
    type: "Comment",
    createdAt: new Date().toISOString(),
    organizationId: "org-001",
    webhookTimestamp: Date.now(),
    webhookId: `wh-${crypto.randomUUID()}`,
    url: "https://linear.app/workspace/issue/TEST-1#comment-1",
    actor: {
      id: "user-human-001",
      type: "user",
      name: "Test User",
    },
    data: {
      id: `comment-${crypto.randomUUID()}`,
      body: "@claude can you write a problem statement for this ticket?",
      issueId: "issue-uuid-001",
      userId: "user-human-001",
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      botActor: null,
    },
  };

  return deepMerge(base, overrides);
}

function deepMerge(target: any, source: any): any {
  const result = { ...target };
  for (const key of Object.keys(source)) {
    if (
      source[key] &&
      typeof source[key] === "object" &&
      !Array.isArray(source[key]) &&
      target[key] &&
      typeof target[key] === "object"
    ) {
      result[key] = deepMerge(target[key], source[key]);
    } else {
      result[key] = source[key];
    }
  }
  return result;
}

// --- HTTP helpers ---

function signPayload(body: string): string {
  return crypto
    .createHmac("sha256", WEBHOOK_SECRET)
    .update(body)
    .digest("hex");
}

async function sendWebhook(
  payload: any,
  options: { validSignature?: boolean; omitSignature?: boolean } = {}
): Promise<{ status: number; body: any; latencyMs: number }> {
  const bodyStr = JSON.stringify(payload);
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };

  if (!options.omitSignature) {
    headers["linear-signature"] = options.validSignature === false
      ? "0000000000000000000000000000000000000000000000000000000000000000"
      : signPayload(bodyStr);
  }

  const start = performance.now();
  const res = await fetch(`${BASE_URL}/webhooks/linear`, {
    method: "POST",
    headers,
    body: bodyStr,
  });

  const latencyMs = Math.round(performance.now() - start);
  let resBody: any;
  try {
    resBody = await res.json();
  } catch {
    resBody = await res.text();
  }

  return { status: res.status, body: resBody, latencyMs };
}

// --- Test runner ---

interface TestResult {
  name: string;
  passed: boolean;
  detail: string;
  latencyMs: number;
}

const results: TestResult[] = [];

function assert(
  name: string,
  condition: boolean,
  detail: string,
  latencyMs: number
) {
  results.push({ name, passed: condition, detail, latencyMs });
}

// --- Test cases ---

async function testHealthEndpoint() {
  const start = performance.now();
  const res = await fetch(`${BASE_URL}/health`);
  const latency = Math.round(performance.now() - start);
  const body = await res.json();

  assert(
    "Health endpoint returns 200",
    res.status === 200 && body.status === "ok",
    `status=${res.status} body=${JSON.stringify(body)}`,
    latency
  );
}

async function testValidWebhook() {
  const payload = makeCommentPayload();
  const res = await sendWebhook(payload);

  assert(
    "Valid webhook returns 200",
    res.status === 200,
    `status=${res.status}`,
    res.latencyMs
  );
}

async function testMissingSignature() {
  const payload = makeCommentPayload();
  const res = await sendWebhook(payload, { omitSignature: true });

  assert(
    "Missing signature returns 401",
    res.status === 401,
    `status=${res.status} body=${JSON.stringify(res.body)}`,
    res.latencyMs
  );
}

async function testInvalidSignature() {
  const payload = makeCommentPayload();
  const res = await sendWebhook(payload, { validSignature: false });

  assert(
    "Invalid signature returns 401",
    res.status === 401,
    `status=${res.status} body=${JSON.stringify(res.body)}`,
    res.latencyMs
  );
}

async function testNonCommentEvent() {
  const payload = makeCommentPayload({ type: "Issue" });
  const res = await sendWebhook(payload);

  assert(
    "Non-Comment type returns 200 (accepted but ignored)",
    res.status === 200,
    `status=${res.status}`,
    res.latencyMs
  );
}

async function testUpdateAction() {
  const payload = makeCommentPayload({ action: "update" });
  const res = await sendWebhook(payload);

  assert(
    "Update action returns 200 (accepted but skipped)",
    res.status === 200,
    `status=${res.status}`,
    res.latencyMs
  );
}

async function testRemoveAction() {
  const payload = makeCommentPayload({ action: "remove" });
  const res = await sendWebhook(payload);

  assert(
    "Remove action returns 200 (accepted but skipped)",
    res.status === 200,
    `status=${res.status}`,
    res.latencyMs
  );
}

async function testBotUserLoopPrevention() {
  const payload = makeCommentPayload({
    actor: { id: BOT_USER_ID, type: "user", name: "Bot User" },
  });
  const res = await sendWebhook(payload);

  assert(
    "Bot user comment returns 200 (accepted, loop prevented)",
    res.status === 200,
    `status=${res.status}`,
    res.latencyMs
  );
}

async function testBotActorLoopPrevention() {
  const payload = makeCommentPayload({
    data: { botActor: { id: "bot-123", name: "SomeBot" } },
  });
  const res = await sendWebhook(payload);

  assert(
    "botActor comment returns 200 (accepted, loop prevented)",
    res.status === 200,
    `status=${res.status}`,
    res.latencyMs
  );
}

async function testNoClaudeMention() {
  const payload = makeCommentPayload({
    data: { body: "This is a regular comment without any mention" },
  });
  const res = await sendWebhook(payload);

  assert(
    "No @claude mention returns 200 (accepted but skipped)",
    res.status === 200,
    `status=${res.status}`,
    res.latencyMs
  );
}

async function testCaseInsensitiveMention() {
  const payload = makeCommentPayload({
    data: { body: "@CLAUDE can you help?" },
  });
  const res = await sendWebhook(payload);

  assert(
    "Case-insensitive @CLAUDE returns 200 (accepted)",
    res.status === 200,
    `status=${res.status}`,
    res.latencyMs
  );
}

async function testMidTextMention() {
  const payload = makeCommentPayload({
    data: { body: "Hey team, I think @claude should weigh in on this" },
  });
  const res = await sendWebhook(payload);

  assert(
    "Mid-text @claude mention returns 200 (accepted)",
    res.status === 200,
    `status=${res.status}`,
    res.latencyMs
  );
}

async function testEmptyBody() {
  const payload = makeCommentPayload({ data: { body: "" } });
  const res = await sendWebhook(payload);

  assert(
    "Empty body returns 200 (accepted but skipped — no mention)",
    res.status === 200,
    `status=${res.status}`,
    res.latencyMs
  );
}

async function testConcurrentRequests() {
  const concurrency = 20;
  const payloads = Array.from({ length: concurrency }, (_, i) =>
    makeCommentPayload({
      data: { body: `@claude concurrent test #${i + 1}` },
      webhookId: `wh-concurrent-${i}`,
    })
  );

  const start = performance.now();
  const responses = await Promise.all(
    payloads.map((p) => sendWebhook(p))
  );
  const totalMs = Math.round(performance.now() - start);

  const allOk = responses.every((r) => r.status === 200);
  const avgLatency = Math.round(
    responses.reduce((s, r) => s + r.latencyMs, 0) / concurrency
  );

  assert(
    `${concurrency} concurrent webhooks all return 200`,
    allOk,
    `all200=${allOk} avgLatency=${avgLatency}ms totalTime=${totalMs}ms`,
    totalMs
  );
}

async function testBurstRequests() {
  const burstSize = 50;
  const payloads = Array.from({ length: burstSize }, (_, i) =>
    makeCommentPayload({
      data: { body: i % 3 === 0 ? `@claude burst #${i}` : `no mention #${i}` },
      webhookId: `wh-burst-${i}`,
    })
  );

  const start = performance.now();
  const responses = await Promise.all(
    payloads.map((p) => sendWebhook(p))
  );
  const totalMs = Math.round(performance.now() - start);

  const allOk = responses.every((r) => r.status === 200);
  const latencies = responses.map((r) => r.latencyMs).sort((a, b) => a - b);
  const p50 = latencies[Math.floor(burstSize * 0.5)];
  const p95 = latencies[Math.floor(burstSize * 0.95)];
  const p99 = latencies[Math.floor(burstSize * 0.99)];

  assert(
    `${burstSize}-request burst all return 200`,
    allOk,
    `all200=${allOk} p50=${p50}ms p95=${p95}ms p99=${p99}ms totalTime=${totalMs}ms`,
    totalMs
  );
}

async function testLargePayload() {
  const largeBody = "@claude " + "x".repeat(50000);
  const payload = makeCommentPayload({ data: { body: largeBody } });
  const res = await sendWebhook(payload);

  assert(
    "Large payload (50KB body) returns 200",
    res.status === 200,
    `status=${res.status} payloadSize=${JSON.stringify(payload).length}`,
    res.latencyMs
  );
}

async function testMalformedJSON() {
  const bodyStr = "{ this is not valid json }}}";
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    "linear-signature": signPayload(bodyStr),
  };

  const start = performance.now();
  const res = await fetch(`${BASE_URL}/webhooks/linear`, {
    method: "POST",
    headers,
    body: bodyStr,
  });
  const latency = Math.round(performance.now() - start);

  // Server should handle gracefully (400 or 500, not crash)
  assert(
    "Malformed JSON does not crash server",
    res.status >= 400 && res.status < 600,
    `status=${res.status}`,
    latency
  );
}

// --- Main ---

async function main() {
  console.log(`\nStress Testing: ${BASE_URL}`);
  console.log("=".repeat(60));

  // Check server is up
  try {
    await fetch(`${BASE_URL}/health`);
  } catch {
    console.error(
      `\nServer not reachable at ${BASE_URL}. Start it with: npm run dev\n`
    );
    process.exit(1);
  }

  // Run all tests sequentially to get clean output
  const tests = [
    testHealthEndpoint,
    testValidWebhook,
    testMissingSignature,
    testInvalidSignature,
    testNonCommentEvent,
    testUpdateAction,
    testRemoveAction,
    testBotUserLoopPrevention,
    testBotActorLoopPrevention,
    testNoClaudeMention,
    testCaseInsensitiveMention,
    testMidTextMention,
    testEmptyBody,
    testLargePayload,
    testMalformedJSON,
    testConcurrentRequests,
    testBurstRequests,
  ];

  for (const test of tests) {
    try {
      await test();
    } catch (error: any) {
      results.push({
        name: test.name,
        passed: false,
        detail: `EXCEPTION: ${error.message}`,
        latencyMs: 0,
      });
    }
  }

  // Print results
  console.log("\nResults:");
  console.log("-".repeat(60));

  let passed = 0;
  let failed = 0;

  for (const r of results) {
    const icon = r.passed ? "PASS" : "FAIL";
    console.log(`  [${icon}] ${r.name}`);
    console.log(`         ${r.detail} (${r.latencyMs}ms)`);
    if (r.passed) passed++;
    else failed++;
  }

  console.log("-".repeat(60));
  console.log(`  Total: ${results.length} | Passed: ${passed} | Failed: ${failed}`);
  console.log("=".repeat(60));

  process.exit(failed > 0 ? 1 : 0);
}

main();
