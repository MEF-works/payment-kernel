# reup-email-bot

**Optional, replaceable sidecar service.** A deterministic email parser that confirms non-custodial P2P payments by calling the backend webhook API. It is **not** core payment logic and the backend does **not** depend on it to start or function. Checkout works in a pending state without this service; merchants can confirm payments manually via the dashboard.

---

## What it is

- **Optional** — Backend and frontend work without it.
- **Replaceable** — Use your own parser, provider, or manual confirmation.
- **Sidecar service** — Runs in its own process and its own Docker container; never inside the backend.
- **Deterministic email parser** — Regex-based extraction of amount and order reference from payment emails (CashApp, Venmo, PayPal, etc.).
- **Non-custodial payment confirmation helper** — Calls the backend webhook when it detects a matching email; backend resolves `merchantId` from `orderId`.

---

## Requirements

- Node.js 18+
- IMAP inbox that receives payment emails (e.g. Gmail with App Password)
- Backend running; same `WEBHOOK_SECRET` as configured here

---

## Setup

1. Copy `.env.example` to `.env` and set:
   - `BACKEND_URL` — base URL of the backend API
   - `WEBHOOK_SECRET` — must match backend `WEBHOOK_SECRET`
   - IMAP credentials and mailbox

2. Run standalone (not inside backend):

   ```bash
   npm install
   npm start
   ```

3. Or run in its own Docker container:

   ```bash
   docker build -t reup-email-bot .
   docker run --env-file .env reup-email-bot
   ```

4. **Same network as backend (recommended on a VM):** If the backend is running with Docker and uses the `backend_reup-network` network, you can run the email bot on that network so it reaches the backend by name:

   ```bash
   cd reup-email-bot
   cp .env.example .env   # set WEBHOOK_SECRET (same as backend), IMAP_*, etc.
   docker compose up -d
   ```

   `docker-compose.yml` sets `BACKEND_URL=http://reup-backend:3000` so the bot calls the backend container. Start the backend first so `backend_reup-network` exists.

---

## What it calls

**P2P order confirmation:** `POST {BACKEND_URL}/api/webhooks/payment-status`

- Body: `orderId`, `txId`, `status: 'verified'`, `amount`, `currency`, `timestamp`, `paymentMethod`, `senderHandle`. Backend accepts payloads without `merchantId` and resolves it from the order.
- Header: `x-webhook-signature: sha256=<HMAC-SHA256(body, WEBHOOK_SECRET)>`.

---

## Parsing

Deterministic regex-based parsing for common provider formats (e.g. “You received $X.XX”, “Note: Order-{id}”). See `parser.js`. Extend or replace the parser as needed; no backend changes required.

---

## Idempotency

Uses email message UID / Message-ID as `txId` where possible; backend deduplicates. Tracks processed UIDs in memory per run.

---

## Limitations

- Only parses formats implemented in `parser.js`. Add patterns for other providers as needed.
- No retries built in; use process-level restart (e.g. Docker restart policy) if desired.
