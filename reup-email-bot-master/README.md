# reup-email-bot

**Optional, replaceable sidecar service.** A deterministic email parser that confirms non-custodial P2P payments by notifying the **Sovereign Payment Kernel** p2p-oracle adapter. The kernel does **not** depend on this service to start; P2P payments remain `pending` until confirmed by email or manual processes.

When used with [payment-kernel](https://github.com/MEF-works/payment-kernel), the bot calls `POST /confirm` on **p2p-oracle** instead of a legacy backend.

---

## What it is

- **Optional** — Other rails (Bitcoin, Lightning) work without it  
- **Replaceable** — Any service can call p2p-oracle `/confirm` with the same payload  
- **Sidecar** — Separate Docker container (`email-bot` in kernel compose)  
- **Deterministic parser** — Regex extraction from Cash App, Venmo, PayPal emails (`parser.js`)  
- **Non-custodial** — Confirms by matching amount + order reference from email text  

---

## Requirements

- Node.js 18+  
- IMAP inbox receiving payment notification emails  
- p2p-oracle running with matching `CONFIRM_SECRET`  

---

## Setup (Sovereign Kernel)

Used automatically when you run `docker compose` from payment-kernel. Configure in `.env`:

```bash
P2P_ORACLE_URL=http://p2p-oracle:3001
CONFIRM_SECRET=your-shared-secret
IMAP_HOST=imap.gmail.com
IMAP_USER=payments@yourstore.com
IMAP_PASSWORD=your-app-password
IMAP_MAILBOX=INBOX
ALLOWED_SENDERS=cash.app@square.com,payments@venmo.com  # optional
```

See [P2P adapter docs](../docs/adapters/p2p.md).

---

## Standalone run

```bash
npm install
cp .env.example .env
npm start
```

---

## What it calls

**Sovereign Kernel:** `POST {P2P_ORACLE_URL}/confirm`

```json
{
  "reference": "ORDER-1234",
  "amount": 49.00,
  "platform": "cashapp"
}
```

Header: `Authorization: Bearer {CONFIRM_SECRET}`

The p2p-oracle maps `reference` → kernel payment ID and notifies rail-router.

---

## Parsing

Emails must include:

- Amount (e.g. `$49.00`)  
- Order reference: `Order-{reference}` (e.g. `Order-ORDER-1234` if API reference is `ORDER-1234`)  

See `parser.js` to extend provider patterns.

---

## Idempotency

Processed message UIDs tracked in memory per run. Duplicate confirmations return success without re-firing the router.

---

## Limitations

- Only formats in `parser.js`  
- In-memory UID cache (resets on restart; backend deduplication recommended at merchant layer)  
- Poll interval default 60s (`POLL_INTERVAL_SEC`)  

---

## Documentation

Full kernel documentation: [docs/README.md](../docs/README.md)
