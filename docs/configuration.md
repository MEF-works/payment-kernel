# Configuration

Configuration is split between **`sovereign.config.js`** (merchant intent, human-readable) and **`.env`** (secrets and infrastructure credentials).

## sovereign.config.js

Loaded by `kernel-api` at startup (`CONFIG_PATH`, default `/app/sovereign.config.js` in Docker).

```javascript
export default {
  merchant: {
    name: "Your Store",
    domain: "yourstore.com",
    currency: "USD",
  },

  rails: {
    bitcoin: { enabled: true },
    lightning: { enabled: true },
    p2p: {
      enabled: true,
      handles: {
        cashapp: "$yourstore",
        venmo: "@yourstore",
        zelle: "pay@yourstore.com",
      },
    },
    stablecoin: { enabled: false },
  },

  compliance: {
    merchantType: "general",
    autoScan: false,
  },

  settlement: {
    bitcoin: process.env.MERCHANT_XPUB || null,
  },

  webhooks: {
    onPaymentSettled: process.env.WEBHOOK_URL,
    secret: process.env.WEBHOOK_SECRET,
  },
};
```

| Field | Purpose |
|-------|---------|
| `merchant.name` | Display name; becomes `merchantId` slug in API (`your-store`) |
| `merchant.domain` | Merchant domain for docs and future URLs |
| `merchant.currency` | Default currency label |
| `rails.*.enabled` | Intent flags (adapters still require env credentials) |
| `rails.p2p.handles` | Display handles (also set in `.env` for p2p-oracle) |
| `webhooks.onPaymentSettled` | Merchant app webhook target |

## Environment variables

### Kernel core

| Variable | Service | Required | Description |
|----------|---------|----------|-------------|
| `KERNEL_PRIVATE_KEY` | rail-router | Yes | 64-char hex ed25519 key for settlement proofs |
| `WEBHOOK_SECRET` | rail-router, kernel-api | Yes | HMAC secret for outbound webhooks |
| `WEBHOOK_URL` | rail-router | No | Merchant URL for `payment.settled` |
| `KERNEL_DOMAIN` | kernel-api | No | Base URL for `pollUrl` (default `http://localhost:3010`) |
| `API_KEY` | kernel-api | No | If set, requires `X-API-Key` header |
| `STATE_DB_PATH` | rail-router | No | SQLite path (default `/data/payments.db`) |

### Adapter discovery (router)

| Variable | Default |
|----------|---------|
| `ADAPTER_BITCOIN_URL` | `http://btcpay-adapter:3002` |
| `ADAPTER_LIGHTNING_URL` | `http://lightning-adapter:3003` |
| `ADAPTER_P2P_URL` | `http://p2p-oracle:3001` |

### BTCPay adapter

| Variable | Required |
|----------|----------|
| `BTCPAY_URL` | Yes (if Bitcoin enabled) |
| `BTCPAY_STORE_ID` | Yes |
| `BTCPAY_API_KEY` | Yes (store-scoped Greenfield) |
| `BTCPAY_WEBHOOK_SECRET` | Yes (for inbound BTCPay webhooks) |
| `ROUTER_URL` | `http://rail-router:3000` |
| `DB_PATH` | `/data/btcpay.db` |

Point BTCPay webhooks to: `http://btcpay-adapter:3002/webhook` (or your public URL).

### Lightning adapter

| Variable | Required |
|----------|----------|
| `LND_REST_URL` | Yes (if Lightning enabled) |
| `LND_MACAROON_HEX` | Yes (invoice macaroon, hex) |
| `LND_TLS_CERT_PATH` | Yes (`/certs/tls.cert` in container) |
| `LND_CERT_DIR` | Host path mounted to `/certs` |
| `SATS_PER_USD` | Yes for USD amounts (e.g. `1500`) |
| `ROUTER_URL` | `http://rail-router:3000` |

### P2P oracle

| Variable | Required |
|----------|----------|
| `CASHAPP_HANDLE` | If Cash App enabled |
| `VENMO_HANDLE` | If Venmo enabled |
| `ZELLE_EMAIL` | If Zelle enabled |
| `CONFIRM_SECRET` | Yes (shared with email-bot) |
| `ROUTER_URL` | `http://rail-router:3000` |

### Email bot

| Variable | Required |
|----------|----------|
| `P2P_ORACLE_URL` | `http://p2p-oracle:3001` |
| `CONFIRM_SECRET` | Same as p2p-oracle |
| `IMAP_HOST` | Yes (if P2P enabled) |
| `IMAP_USER` | Yes |
| `IMAP_PASSWORD` | Yes |
| `IMAP_MAILBOX` | Default `INBOX` |
| `POLL_INTERVAL_SEC` | Default `60` |
| `ALLOWED_SENDERS` | Optional comma-separated filter |

## Applying changes

After editing `.env`:

```bash
docker compose restart
```

After editing `sovereign.config.js`:

```bash
docker compose restart kernel-api
```

## sovereign-keys.json

Generated at install. Contains:

```json
{
  "merchantName": "...",
  "domain": "...",
  "privateKey": "hex...",
  "publicKey": "hex...",
  "generatedAt": "ISO-8601",
  "warning": "Never share your private key..."
}
```

- **Never commit** to git (in `.gitignore`)  
- **Back up** offline before production  
- `privateKey` must match `KERNEL_PRIVATE_KEY` in `.env`  

## Example .env

See [`.env.example`](../.env.example) in the repository root.
