# Architecture

The Sovereign Payment Kernel is a **single-merchant, self-hosted** payment stack. Complexity lives in adapters; integrators see three SDK methods and one HTTP API.

## Design principles

1. **Router is Hermes** — one orchestrator, adapter-agnostic  
2. **Adapters are replaceable** — Docker containers, standard HTTP contract  
3. **Settlement in router (v1)** — `KERNEL_PRIVATE_KEY` signs proofs; no separate vault in v1  
4. **kernel-api is the public boundary** — never call `rail-router` from storefront code  
5. **First rail to settle wins** — multi-rail checkout, single settlement  

## Layer model

```
┌─────────────────────────────────────┐
│  Layer 3 — Settlement + proof       │
│  ed25519 signatures, SQLite audit    │
│  (router settlement.ts, v1)         │
└──────────────────┬──────────────────┘
                   │
┌──────────────────▼──────────────────┐
│  Layer 2 — Rail adapters            │
│  btcpay | lightning | p2p-oracle    │
└──────────────────┬──────────────────┘
                   │
┌──────────────────▼──────────────────┐
│  Layer 1 — Rail router              │
│  health, select, poll, webhook      │
└─────────────────────────────────────┘
```

## Service topology

```mermaid
flowchart TB
  Dev[Developer / Storefront]
  API[kernel-api :3010]
  Router[rail-router :3000]
  BTC[btcpay-adapter :3002]
  LN[lightning-adapter :3003]
  P2P[p2p-oracle :3001]
  Email[email-bot]
  BTCPay[BTCPay Server]
  LND[LND]
  IMAP[IMAP inbox]

  Dev --> API
  API --> Router
  Router --> BTC
  Router --> LN
  Router --> P2P
  BTC --> BTCPay
  LN --> LND
  Email -->|POST /confirm| P2P
  P2P -->|POST /webhook| Router
  BTC -->|POST /webhook| Router
```

## Payment lifecycle

### Create

1. Client `POST /v1/payment` → kernel-api  
2. kernel-api `POST /payment` → rail-router (adds `merchantId` from config)  
3. Router discovers healthy adapters via `GET /health`  
4. Router selects rails (`auto` = all healthy; see rail selection rules)  
5. Router `POST /payment-request` on each adapter with `kernelPaymentId`  
6. Router builds unified `PaymentObject`, saves SQLite, starts 5s poll loop  

### Confirm

**Poll path (all rails):** every 5s, router calls `GET /payment/:railPaymentId/status` on each active rail. First `settled` triggers confirmation.

**Push path:**

| Source | Target |
|--------|--------|
| BTCPay `InvoiceSettled` | btcpay-adapter `/webhook` → router |
| Email parsed payment | email-bot → p2p-oracle `/confirm` → router |
| Lightning | Poll only (v1) |

### Settle

1. Router `handleConfirmation` — status `confirming` → fetch proof from adapter → sign with `KERNEL_PRIVATE_KEY`  
2. Status `settled`, stop polling  
3. Outbound webhook `payment.settled` to `WEBHOOK_URL` (if configured)  

## State machine

Every payment follows exactly these transitions:

```
pending ──► confirming ──► settled
   │              │
   ├──► expired   └──► failed
   └──► failed
```

| Status | Meaning |
|--------|---------|
| `pending` | Created, awaiting customer payment |
| `confirming` | Signal received, verifying with adapter |
| `settled` | Confirmed, signed proof written |
| `expired` | `expiresAt` passed without settlement |
| `failed` | Explicit failure from adapter |

No other transitions exist in v1.

## Rail selection (`auto`)

| Condition | Behavior |
|-----------|----------|
| Default | All healthy adapters receive a payment request |
| `railPreference: bitcoin` | Bitcoin only (error if unhealthy) |
| `railPreference: lightning` | Lightning only |
| `railPreference: p2p` | P2P oracle only |
| USD &lt; $10 | Lightning sorted first (still all healthy rails in auto) |
| USD &gt; $1000 | Bitcoin sorted first |

## Adapter HTTP contract

Every adapter exposes:

```
GET  /health
POST /payment-request
GET  /payment/:railPaymentId/status
GET  /payment/:railPaymentId/proof
```

Router proxies these via `ADAPTER_*_URL` environment variables. Timeout: **5 seconds** (adapters may use 10s for slow upstreams).

## Data stores

| Service | Storage | Path |
|---------|---------|------|
| rail-router | SQLite | `/data/payments.db` |
| btcpay-adapter | SQLite | `/data/btcpay.db` |
| lightning-adapter | SQLite | `/data/lightning.db` |
| p2p-oracle | SQLite | `/data/p2p-oracle.db` |
| kernel-api | Stateless | — |

## Network boundaries

| Exposure | Services |
|----------|----------|
| Public (host port) | `kernel-api:3010` |
| Internal (Docker network only) | `rail-router`, all adapters, `email-bot` |

Do not expose adapter ports or the router to the public internet without a reverse proxy and authentication.

## v1 boundaries (explicit non-goals)

- Multi-tenant / Postgres — single merchant, SQLite  
- `settlement-vault` service — v2  
- Card processing (Stripe, etc.) — out of scope  
- Hosted SaaS kernel — self-hosted only  
- Compliance engine in compose — planned; config stub exists  

## Related docs

- [Adapter contract](adapters/README.md)  
- [API reference](api.md)  
- [Security](security.md)  
