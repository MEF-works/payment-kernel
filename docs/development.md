# Development

Guide for contributors working on the Sovereign Payment Kernel monorepo.

## Repository layout

```
payment-kernel/
├── router/                  # rail-router
├── kernel-api/              # Public API + SDK
├── adapters/
│   ├── btcpay/
│   ├── lightning/
│   └── p2p-oracle/
├── reup-email-bot-master/
├── create-sovereign-kernel/
├── docker-compose.yml
└── docs/
```

## Prerequisites

- Node.js 18+  
- Docker Desktop  
- Git  

## Build all services

```bash
npm run router:build
npm run kernel-api:build
npm run btcpay:build
npm run lightning:build
npm run p2p:build
npm run installer:build
```

## Local development (single service)

### Router

```bash
cd router
npm install
npm run dev          # tsx watch
```

Env: `STATE_DB_PATH=./data/payments.db`, adapter URLs pointing to running adapters or mocks.

### kernel-api

```bash
cd kernel-api
npm install
CONFIG_PATH=../sovereign.config.js ROUTER_URL=http://localhost:3000 npm run dev
```

### Installer

```bash
npm run installer:dev
```

Run from repo root so `docker-compose.yml` is found.

## Docker development

Full stack:

```bash
cp .env.example .env
# Fill required values
docker compose up --build
```

Rebuild one service:

```bash
docker compose build btcpay-adapter
docker compose up -d btcpay-adapter
```

## TypeScript

All services use **strict** TypeScript. Explicit return types required.

```bash
cd router && npm run build
```

## Testing payments locally

Without real BTCPay/LND, you can:

1. Run only `rail-router` + `p2p-oracle` + `email-bot` (configure IMAP)  
2. Mock adapter health endpoints  
3. Use `railPreference: "p2p"` after P2P handles are set  

## Adapter development

Implement four endpoints per [Adapter contract](adapters/README.md). Use SQLite for `kernelPaymentId` mapping.

Test with curl:

```bash
curl -X POST http://localhost:3001/payment-request \
  -H "Content-Type: application/json" \
  -d '{
    "kernelPaymentId": "test-uuid",
    "amount": 10,
    "currency": "USD",
    "reference": "DEV-001",
    "expiryMinutes": 30
  }'
```

## Code conventions

- Match existing file structure — do not add utils folders without reason  
- Typed errors (`KernelError`, `AdapterError`) — never throw strings  
- Adapter HTTP timeouts: 5s (router), 10s (upstream BTCPay/LND)  
- `railName` for P2P is always `p2p`, never `cashapp`  

## Publishing create-sovereign-kernel

```bash
cd create-sovereign-kernel
npm run build
npm publish   # when ready for npm registry
```

Package must include `dist/` and `templates/` per `package.json` `files` field.

## Related

- [Architecture](architecture.md)  
- [Troubleshooting](troubleshooting.md)  
- [CONTRIBUTING.md](../CONTRIBUTING.md)  
