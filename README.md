# Sovereign Payment Kernel

A self-hostable payment operating system that installs in one command, owns every rail, and answers to nobody.

> **Proof:** One merchant. $1,000,000+ processed.  
> Zero processor shutdowns. Zero bans. Zero "account review" emails.  
> [See the case study →](https://reuppro.com)

Handles Bitcoin, Lightning, Cash App, Venmo, and Zelle from a single kernel on your infrastructure. Your keys. Your rails. Your settlement. No API keys that can be revoked. No accounts that can be suspended. No processors that can shut you down.

**Repository:** [github.com/MEF-works/payment-kernel](https://github.com/MEF-works/payment-kernel)

---

## Install

```bash
git clone https://github.com/MEF-works/payment-kernel.git
cd payment-kernel
npm run installer:dev
```

Or, when published to npm:

```bash
npx create-sovereign-kernel
```

The installer asks five questions, generates keys, writes config, starts Docker, and runs health checks. See [Installation](docs/installation.md).

---

## Quick start

```bash
cp .env.example .env
# Edit .env — at minimum KERNEL_PRIVATE_KEY, CONFIRM_SECRET, and rail credentials

docker compose up --build -d
```

Create a test payment:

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

- **Dashboard:** http://localhost:3010/dashboard  
- **API:** http://localhost:3010/v1  

Full guide: [Getting started](docs/getting-started.md)

---

## What it does

| Capability | Description |
|------------|-------------|
| Multi-rail checkout | One payment object with Bitcoin address, Lightning invoice, and P2P deeplinks |
| Rail orchestration | Healthy rails selected automatically; first to settle wins |
| Settlement proofs | ed25519-signed records for every settled payment |
| Merchant webhooks | HMAC-signed `payment.settled` events to your app |
| P2P confirmation | Email bot → p2p-oracle → router (no custodial processor) |

---

## Architecture

```
Developers  →  kernel-api :3010  (public)
                    ↓
              rail-router :3000  (internal)
                    ↓
    ┌───────────────┼───────────────┐
    ↓               ↓               ↓
btcpay-adapter  lightning-adapter  p2p-oracle :3001
   :3002            :3003              ↑
                                   email-bot
```

Three layers:

1. **Rail router** — receives requests, selects rails, polls confirmations, signs proofs  
2. **Rail adapters** — BTCPay, LND, P2P oracle (Dockerized, replaceable)  
3. **Settlement** — kernel signing in v1 (`KERNEL_PRIVATE_KEY`); proofs stored in router SQLite  

Details: [Architecture](docs/architecture.md)

---

## Documentation

| Document | Audience |
|----------|----------|
| [Getting started](docs/getting-started.md) | New operators |
| [Installation](docs/installation.md) | `create-sovereign-kernel` |
| [Configuration](docs/configuration.md) | `sovereign.config.js` + `.env` |
| [API reference](docs/api.md) | Integrators |
| [Webhooks](docs/webhooks.md) | Backend developers |
| [Adapters](docs/adapters/README.md) | Rail setup |
| [Security](docs/security.md) | Keys, HMAC, network |
| [Development](docs/development.md) | Contributors |
| [Operations](docs/operations.md) | Production runbook |
| [Troubleshooting](docs/troubleshooting.md) | Common failures |

---

## SDK

```javascript
import { SovereignKernel } from 'sovereign-kernel';

const kernel = new SovereignKernel({
  apiUrl: 'http://localhost:3010',
  apiKey: process.env.API_KEY,
  webhookSecret: process.env.WEBHOOK_SECRET,
});

const payment = await kernel.createPayment({
  amount: 49.0,
  currency: 'USD',
  reference: 'ORDER-1234',
  railPreference: 'auto',
});

const status = await kernel.getPaymentStatus(payment.id);

const event = kernel.verifyEvent(rawBody, req.headers['sovereign-signature']);
```

Three public methods: `createPayment`, `getPaymentStatus`, `verifyEvent`.

---

## Services

| Service | Port | Role |
|---------|------|------|
| `kernel-api` | 3010 | Public HTTP + SDK surface |
| `rail-router` | 3000 | Internal orchestration |
| `btcpay-adapter` | 3002 | Bitcoin on-chain |
| `lightning-adapter` | 3003 | Lightning invoices |
| `p2p-oracle` | 3001 | P2P deeplinks + reference mapping |
| `email-bot` | — | IMAP P2P confirmation |

---

## Project structure

```
payment-kernel/
├── router/                 # Rail router (Layer 1)
├── kernel-api/             # Public API + SDK
├── adapters/
│   ├── btcpay/
│   ├── lightning/
│   └── p2p-oracle/
├── reup-email-bot-master/  # P2P email confirmation sidecar
├── create-sovereign-kernel/  # Installer CLI
├── docker-compose.yml
├── sovereign.config.js
└── docs/
```

---

## Non-negotiables

1. **Merchant keys stay local** — generated at install; never transmitted by the kernel  
2. **One-command install** — `create-sovereign-kernel`  
3. **Every rail is optional** — at least one healthy rail required  
4. **Failure is explicit** — statuses and logs are actionable  
5. **Settlement proof is permanent** — signed record per settled payment  

---

## License

MIT License — Copyright (c) 2026 Sovereign Stack Inc. See [LICENSE](LICENSE).

---

## Support

- Issues: [GitHub Issues](https://github.com/MEF-works/payment-kernel/issues)  
- Docs: [docs/](docs/README.md)
