# Linear + Claude AI Webhook Integration

An agentic workflow that automatically responds to `@claude` mentions in Linear issue comments using Claude AI. When someone comments `@claude can you write the problem statement for this ticket?`, Claude reads the full issue context and replies with an intelligent response — posted right back as a comment.

## How It Works

```
User posts comment: "@claude can you explain this?"
        |
        v
Linear fires webhook --> POST /webhooks/linear
        |
        v
Verify HMAC-SHA256 signature (reject if invalid)
        |
        v
Respond 200 OK immediately (Linear requires <5s)
        |
        v  (async processing)
Guard clauses: skip if not "create", skip bot replies, check @claude mention
        |
        v
Fetch issue context from Linear API (title, description, status, labels)
        |
        v
Send comment + context to Claude AI (Anthropic API)
        |
        v
Post Claude's response as a new comment on the same issue
```

## Project Structure

```
Linear-clauede/
├── src/
│   ├── index.ts                   # Express server entry point
│   ├── config/
│   │   └── env.ts                 # Environment variable loading & validation
│   ├── middleware/
│   │   └── verifySignature.ts     # HMAC-SHA256 webhook signature verification
│   ├── routes/
│   │   └── webhook.ts             # POST /webhooks/linear route handler
│   ├── services/
│   │   ├── linear.ts              # Linear GraphQL API client (fetch issue, create comment)
│   │   ├── claude.ts              # Anthropic SDK client (generate AI response)
│   │   └── commentProcessor.ts    # Core orchestrator: detect mention -> fetch -> respond
│   ├── types/
│   │   └── webhook.ts             # TypeScript interfaces for webhook payloads
│   └── test/
│       └── stress.ts              # Stress test suite (17 tests)
├── .env.example                   # Template for environment variables
├── .gitignore
├── Dockerfile                     # Multi-stage production Docker image
├── docker-compose.yml             # Docker orchestration with health checks
├── package.json
├── tsconfig.json
└── README.md
```

## Prerequisites

- **Node.js 18+** and **npm**
- **ngrok** account (free tier works) — for exposing localhost during development
- **Linear** workspace with admin access
- **Anthropic** API key — from [console.anthropic.com](https://console.anthropic.com)
- **Docker** (optional) — for production deployment

---

## Environment Variables

Create a `.env` file from the template:

```bash
cp .env.example .env
```

| Variable | Purpose | Where to Get It |
|---|---|---|
| `LINEAR_API_KEY` | Authenticates requests to Linear's GraphQL API | Linear -> Settings -> Account -> Security & Access -> **API Keys** |
| `LINEAR_WEBHOOK_SECRET` | Verifies incoming webhooks are genuinely from Linear | Returned when you create the webhook (Step 6 below) |
| `LINEAR_BOT_USER_ID` | Your Linear user ID tied to the API key | Discovered automatically (Step 4 below) |
| `ANTHROPIC_API_KEY` | Authenticates requests to Claude AI | [console.anthropic.com](https://console.anthropic.com) -> **API Keys** |
| `PORT` | Server port (default: `3000`) | Your choice |

---

## Quick Start (Fresh Setup)

### Step 1: Clone and install

```bash
git clone <your-repo-url>
cd Linear-clauede
npm install
```

### Step 2: Create your `.env` file

```bash
cp .env.example .env
```

### Step 3: Get your Linear API key

Go to **Linear -> Settings -> Account -> Security & Access -> API Keys** and create a new key. Paste it into `.env`:

```
LINEAR_API_KEY=lin_api_your_key_here
```

### Step 4: Get your Anthropic API key

Go to [console.anthropic.com](https://console.anthropic.com) -> **API Keys** and create a new key. Paste it into `.env`:

```
ANTHROPIC_API_KEY=sk-ant-your_key_here
```

### Step 5: Discover your bot user ID

Run this command (replace `YOUR_LINEAR_API_KEY` with your actual key):

```bash
curl -s -X POST https://api.linear.app/graphql \
  -H "Content-Type: application/json" \
  -H "Authorization: YOUR_LINEAR_API_KEY" \
  -d '{"query":"{ viewer { id name } }"}'
```

Copy the `id` from the response and paste it into `.env`:

```
LINEAR_BOT_USER_ID=the-uuid-from-response
```

### Step 6: Start the server

```bash
npm run dev
```

You should see:

```
Linear-Claude webhook server running on port 3000
Webhook endpoint: POST /webhooks/linear
Health check: GET /health
```

### Step 7: Start ngrok (in a second terminal)

```bash
ngrok http 3000
```

Copy the public `https://` URL ngrok gives you (e.g. `https://abc123.ngrok-free.dev`).

> **First time using ngrok?** Sign up at [dashboard.ngrok.com](https://dashboard.ngrok.com/signup), then run:
> ```bash
> ngrok config add-authtoken YOUR_NGROK_TOKEN
> ```

### Step 8: Create the webhook in Linear

Run this command (replace `YOUR_LINEAR_API_KEY` and `YOUR_NGROK_URL`):

```bash
curl -s -X POST https://api.linear.app/graphql \
  -H "Content-Type: application/json" \
  -H "Authorization: YOUR_LINEAR_API_KEY" \
  -d '{"query":"mutation { webhookCreate(input: { url: \"https://YOUR_NGROK_URL/webhooks/linear\", resourceTypes: [\"Comment\"], allPublicTeams: true, label: \"Claude AI Bot\" }) { success webhook { id secret } } }"}'
```

Copy the `secret` from the response and paste it into `.env`:

```
LINEAR_WEBHOOK_SECRET=lin_wh_the_secret_from_response
```

Then **restart the server** (Ctrl+C and `npm run dev` again).

### Step 9: Test it!

1. Verify health check:
   ```bash
   curl http://localhost:3000/health
   # Should return: {"status":"ok","timestamp":"..."}
   ```

2. Go to **any issue** in your Linear workspace

3. Post a comment:
   ```
   @claude can you write a problem statement for this ticket?
   ```

4. Wait ~10 seconds — Claude's reply should appear as a new comment!

---

## Running with Docker

For production or always-on deployment:

```bash
# Build and start (runs in background)
docker compose up -d --build

# View logs
docker compose logs -f

# Stop
docker compose down

# Restart
docker compose restart
```

The container will:
- **Auto-restart** if it crashes (`restart: unless-stopped`)
- **Auto-restart** after Docker/machine reboots
- **Health check** every 30s via `GET /health`

---

## Migrating to a Different Account or Device

**Zero code changes needed.** Only update the `.env` file:

### What to change

| Variable | Action |
|---|---|
| `LINEAR_API_KEY` | Replace with the new account's API key |
| `LINEAR_BOT_USER_ID` | Discover the new user ID (see command below) |
| `LINEAR_WEBHOOK_SECRET` | Create a new webhook (see command below), use its secret |
| `ANTHROPIC_API_KEY` | Replace only if switching Anthropic accounts |
| `PORT` | No change needed |

### macOS / Linux

```bash
# 1. Clone repo and install
git clone https://github.com/Naveenrod/linear-claude-web-hook.git
cd linear-claude-web-hook
npm install
cp .env.example .env

# 2. Add your new LINEAR_API_KEY and ANTHROPIC_API_KEY to .env

# 3. Discover the new bot user ID
curl -s -X POST https://api.linear.app/graphql \
  -H "Content-Type: application/json" \
  -H "Authorization: YOUR_NEW_LINEAR_API_KEY" \
  -d '{"query":"{ viewer { id } }"}'
# Copy the "id" -> paste as LINEAR_BOT_USER_ID in .env

# 4. Start the server + ngrok
npm run dev          # Terminal 1
ngrok http 3000      # Terminal 2

# 5. Create webhook in the new workspace
curl -s -X POST https://api.linear.app/graphql \
  -H "Content-Type: application/json" \
  -H "Authorization: YOUR_NEW_LINEAR_API_KEY" \
  -d '{"query":"mutation { webhookCreate(input: { url: \"https://YOUR_NGROK_URL/webhooks/linear\", resourceTypes: [\"Comment\"], allPublicTeams: true, label: \"Claude AI Bot\" }) { success webhook { id secret } } }"}'
# Copy the "secret" -> paste as LINEAR_WEBHOOK_SECRET in .env

# 6. Restart server and test
# Ctrl+C the server, then:
npm run dev
curl http://localhost:3000/health
```

### Windows (PowerShell)

**Prerequisites:** Install [Node.js](https://nodejs.org) (LTS), [Git](https://git-scm.com/download/win), [ngrok](https://ngrok.com/download), and optionally [Docker Desktop](https://www.docker.com/products/docker-desktop/).

```powershell
# 1. Clone repo and install
git clone https://github.com/Naveenrod/linear-claude-web-hook.git
cd linear-claude-web-hook
npm install
copy .env.example .env

# 2. Open .env in your editor and add LINEAR_API_KEY and ANTHROPIC_API_KEY
notepad .env

# 3. Discover the new bot user ID
curl -s -X POST https://api.linear.app/graphql -H "Content-Type: application/json" -H "Authorization: YOUR_NEW_LINEAR_API_KEY" -d "{\"query\":\"{ viewer { id name } }\"}"
# Copy the "id" -> paste as LINEAR_BOT_USER_ID in .env

# 4. Start the server + ngrok
npm run dev          # Terminal 1
ngrok http 3000      # Terminal 2

# 5. Create webhook in the new workspace
curl -s -X POST https://api.linear.app/graphql -H "Content-Type: application/json" -H "Authorization: YOUR_NEW_LINEAR_API_KEY" -d "{\"query\":\"mutation { webhookCreate(input: { url: \\\"https://YOUR_NGROK_URL/webhooks/linear\\\", resourceTypes: [\\\"Comment\\\"], allPublicTeams: true, label: \\\"Claude AI Bot\\\" }) { success webhook { id secret } } }\"}"
# Copy the "secret" -> paste as LINEAR_WEBHOOK_SECRET in .env

# 6. Restart server and test
npm run dev
curl http://localhost:3000/health
```

> **Windows key differences:**
> - Use `copy` instead of `cp`
> - Use double quotes `"` for curl JSON and escape inner quotes with `\"`
> - Use PowerShell or Command Prompt (not bash)
> - Everything else (npm, docker, ngrok) works identically

---

## Available Scripts

| Command | Description |
|---|---|
| `npm run dev` | Start dev server with hot reload (uses `tsx watch`) |
| `npm run build` | Compile TypeScript to `dist/` |
| `npm run start` | Run compiled production build |
| `npm run test:stress` | Run the 17-test stress test suite |

---

## Stress Testing

Run the stress tests against a running server:

```bash
# Terminal 1: Start server
npm run dev

# Terminal 2: Run tests
npm run test:stress
```

The suite covers **17 tests**:

| Category | Tests |
|---|---|
| Health check | `GET /health` returns 200 |
| Signature verification | Valid, missing, and invalid signatures |
| Event filtering | Non-Comment types, update/remove actions |
| Loop prevention | Bot user ID, botActor field |
| Mention detection | No mention, case-insensitive, mid-text, empty body |
| Edge cases | 50KB payload, malformed JSON |
| Load testing | 20 concurrent requests, 50-request burst |

---

## Technical Details

### Guard Clauses (Loop Prevention)

The comment processor runs these checks in order before processing:

1. **Action check** — Only process `create` events (skip `update`, `remove`)
2. **Bot actor check** — Skip if `botActor` is present (OAuth app scenario)
3. **Reply prefix check** — Skip if comment starts with `**Claude AI Response:**` (primary loop prevention)
4. **Mention check** — Skip if `@claude` is not found in the comment (case-insensitive)

### Why Respond 200 Before Processing?

Linear requires webhook endpoints to respond within **5 seconds**. Since the full flow (fetch issue + Claude API + post comment) takes 5-15 seconds, we respond immediately and process asynchronously. This means:
- Linear considers the webhook delivered successfully
- If async processing fails, Linear won't retry (we already sent 200)
- Errors are logged server-side

### Webhook Signature Verification

Every incoming webhook is verified using **HMAC-SHA256**:
- The `Linear-Signature` header contains the signature
- We compute `HMAC-SHA256(raw_body, webhook_secret)` and compare
- Uses `crypto.timingSafeEqual()` to prevent timing attacks
- Raw body is preserved using `express.raw()` (not `express.json()`)

---

## Troubleshooting

### Server crashes with "Missing required environment variable"
All 4 API keys are mandatory. Make sure your `.env` file has valid values for `LINEAR_API_KEY`, `LINEAR_WEBHOOK_SECRET`, `LINEAR_BOT_USER_ID`, and `ANTHROPIC_API_KEY`.

### ngrok says "authentication failed"
You need to configure your ngrok authtoken:
```bash
ngrok config add-authtoken YOUR_TOKEN
```
Get your token from [dashboard.ngrok.com/get-started/your-authtoken](https://dashboard.ngrok.com/get-started/your-authtoken).

### Webhook comes through but Claude doesn't reply
Check the server logs. Common causes:
- **Loop prevention triggered** — If you're the API key owner AND the commenter, the reply prefix check handles this. Make sure your comment doesn't start with `**Claude AI Response:**`
- **Invalid Anthropic API key** — Check your `ANTHROPIC_API_KEY` is correct
- **Rate limited** — Linear allows 1,500 requests/hour; Anthropic has its own limits

### Port 3000 already in use
```bash
# Find and kill the process using port 3000
kill $(lsof -t -i:3000)
```

### Webhook returns 401 "Invalid signature"
Your `LINEAR_WEBHOOK_SECRET` in `.env` doesn't match the webhook's signing secret. Re-create the webhook or check the secret in Linear -> Settings -> API -> Webhooks.

### ngrok URL changed after restart
ngrok free tier assigns a new URL each time. You'll need to:
1. Update the webhook URL in Linear (delete old webhook, create new one)
2. Update `LINEAR_WEBHOOK_SECRET` with the new webhook's secret
3. Restart the server

For a stable URL, use [ngrok's paid plan](https://ngrok.com/pricing) or deploy with Docker to a cloud provider with a fixed domain.
