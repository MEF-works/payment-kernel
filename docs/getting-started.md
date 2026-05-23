# Getting started

This guide takes you from zero to a working payment on your machine in under thirty minutes.

## Prerequisites

| Requirement | Version / notes |
|-------------|-----------------|
| Docker Desktop | Running daemon; Compose v2 (`docker compose`) |
| Node.js | 18+ (for installer and local builds) |
| Git | To clone the repository |
| Port 3010 | Free on the host (kernel-api) |

Optional, depending on rails you enable:

| Rail | You need |
|------|----------|
| Bitcoin | BTCPay Server with Greenfield API access |
| Lightning | LND node with REST + invoice macaroon |
| P2P | IMAP inbox that receives Cash App / Venmo / Zelle emails |

## 1. Clone and install

```bash
git clone https://github.com/MEF-works/payment-kernel.git
cd payment-kernel
```

Run the installer from the repo root (where `docker-compose.yml` lives):

```bash
npm install --prefix create-sovereign-kernel
npm run installer:dev
```

The installer will:

1. Verify Docker and Node  
2. Ask five questions (store name, domain, rails, P2P handles, webhook URL)  
3. Generate `sovereign-keys.json` and `.env`  
4. Write `sovereign.config.js`  
5. Run `docker compose up -d`  
6. Poll health endpoints  

See [Installation](installation.md) for question details.

**Manual alternative:** copy `.env.example` to `.env`, generate keys, edit config, then `docker compose up --build -d`.

## 2. Configure rail credentials

After install, edit `.env` for each enabled rail, then restart:

```bash
docker compose restart
```

| Rail | Required variables |
|------|-------------------|
| Bitcoin | `BTCPAY_URL`, `BTCPAY_STORE_ID`, `BTCPAY_API_KEY`, `BTCPAY_WEBHOOK_SECRET` |
| Lightning | `LND_REST_URL`, `LND_MACAROON_HEX`, mount `tls.cert` at `LND_CERT_DIR` |
| P2P | `IMAP_HOST`, `IMAP_USER`, `IMAP_PASSWORD`, `CASHAPP_HANDLE` / `VENMO_HANDLE` / `ZELLE_EMAIL` |

Full reference: [Configuration](configuration.md).

## 3. Verify services

```bash
curl http://localhost:3010/health
curl http://localhost:3000/health   # internal — only if port exposed
```

Open the dashboard: http://localhost:3010/dashboard

## 4. Create a test payment

Use the API key from your generated `.env`:

```bash
curl -X POST http://localhost:3010/v1/payment \
  -H "Content-Type: application/json" \
  -H "X-API-Key: YOUR_API_KEY" \
  -d '{
    "amount": 1.00,
    "currency": "USD",
    "reference": "TEST-001",
    "railPreference": "auto"
  }'
```

**Response** includes `rails` with every healthy adapter:

```json
{
  "id": "uuid",
  "status": "pending",
  "amount": 1,
  "currency": "USD",
  "reference": "TEST-001",
  "pollUrl": "http://localhost:3010/v1/payment/{id}/status",
  "rails": {
    "bitcoin": { "address": "...", "amountBTC": "...", "amountSats": 0 },
    "lightning": { "invoice": "lnbc...", "amountSats": 1500 },
    "cashapp": { "handle": "$merchant", "amount": 1, "deeplink": "..." }
  },
  "expiresAt": 1234567890000,
  "createdAt": 1234567890000
}
```

## 5. Complete a test payment

Pick one rail from the response:

| Rail | Action |
|------|--------|
| Bitcoin | Send BTC to `rails.bitcoin.address` |
| Lightning | Pay `rails.lightning.invoice` |
| P2P | Pay via deeplink; email must contain `Order-TEST-001` and matching amount |

Poll status:

```bash
curl http://localhost:3010/v1/payment/PAYMENT_ID/status \
  -H "X-API-Key: YOUR_API_KEY"
```

When `status` is `settled`, check `settlementProof` on the full payment object:

```bash
curl http://localhost:3010/v1/payment/PAYMENT_ID \
  -H "X-API-Key: YOUR_API_KEY"
```

## 6. Receive webhooks (optional)

If you set `WEBHOOK_URL` in `.env`, the router delivers:

```json
{
  "event": "payment.settled",
  "payment": { ... },
  "timestamp": 1234567890000
}
```

Header: `X-Kernel-Signature: <hmac-sha256-hex>`

Verify with [Webhooks](webhooks.md) or `kernel.verifyEvent()`.

## P2P reference format

The email parser looks for **`Order-{reference}`** in subject or body. If your `reference` is `TEST-001`, the customer note should include `Order-TEST-001`.

## Next steps

- [API reference](api.md) — integrate your storefront  
- [Operations](operations.md) — production checklist  
- [Security](security.md) — backup `sovereign-keys.json`  
