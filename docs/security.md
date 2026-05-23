# Security

The Sovereign Payment Kernel is designed for **self-hosted, single-merchant** operation. You control the infrastructure, keys, and data.

## Threat model (v1)

| Asset | Risk | Mitigation |
|-------|------|------------|
| `KERNEL_PRIVATE_KEY` | Forged settlement proofs | Store offline; never commit; rotate with care |
| `API_KEY` | Unauthorized payment creation | Always set in production |
| `CONFIRM_SECRET` | Fake P2P confirmations | Strong random secret; internal network only |
| `WEBHOOK_SECRET` | Spoofed settlement webhooks to merchant | HMAC verification required |
| Adapter ports | Direct manipulation | Do not expose publicly |
| IMAP credentials | Email inbox access | App passwords; dedicated inbox |

## Key management

### sovereign-keys.json

Generated at install. Contains ed25519 private key in hex.

- Back up to encrypted offline storage  
- Never commit to version control  
- Losing the key does not lose funds, but **invalidates proof continuity** for past settlements signed with that key  

### KERNEL_PRIVATE_KEY

Must match `sovereign-keys.json` `privateKey` field. Used by rail-router to sign settlement proofs.

### Merchant Bitcoin keys

`MERCHANT_XPUB` in config (optional) is for display/future use — the kernel **never transmits** merchant private keys.

## Network architecture

### Recommended production layout

```
Internet
    │
    ▼
[Reverse proxy + TLS]
    │
    ├──► kernel-api :3010  (only public service)
    │
    └──► (optional) admin tools

Docker internal network:
    rail-router, adapters, email-bot  (no public ports)
```

### Do not expose

| Port | Service |
|------|---------|
| 3000 | rail-router |
| 3001 | p2p-oracle |
| 3002 | btcpay-adapter |
| 3003 | lightning-adapter |

## Authentication

| Surface | Mechanism |
|---------|-----------|
| kernel-api | `X-API-Key` when `API_KEY` set |
| p2p-oracle `/confirm` | `Authorization: Bearer CONFIRM_SECRET` |
| BTCPay webhook | `BTCPay-Sig` HMAC |
| Merchant webhook | `X-Kernel-Signature` HMAC |
| LND REST | Macaroon + mTLS |

## Settlement proofs

Proofs are ed25519 signatures over:

```json
{
  "paymentId": "...",
  "railUsed": "...",
  "amount": 49,
  "currency": "USD",
  "settledAt": 1710001000000,
  "railTxId": "..." 
}
```

Verify using the public key derived from your backed-up keypair.

## Secrets in .env

| Secret | Rotation |
|--------|----------|
| `WEBHOOK_SECRET` | Rotate in `.env`; update merchant verifier; `docker compose restart` |
| `CONFIRM_SECRET` | Rotate in `.env` for both p2p-oracle and email-bot |
| `API_KEY` | Rotate; update integrators |
| `BTCPAY_API_KEY` | Rotate in BTCPay UI |
| `LND_MACAROON_HEX` | Issue restricted invoice macaroon |

## Docker

- Run containers as non-root where possible  
- Pin image versions in production  
- Scan images periodically  
- Limit volume access to host backup paths  

## Email bot

- Use a **dedicated** inbox for payment notifications  
- Restrict `ALLOWED_SENDERS` to provider domains  
- Use app-specific passwords (not primary account password)  

## Compliance note

`sovereign.config.js` includes a `compliance` stub. A compliance engine is planned but not included in v1 compose. Operators remain responsible for jurisdictional requirements.

## Reporting vulnerabilities

Report security issues privately to the repository maintainers via GitHub Security Advisories or your organization's security contact. Do not open public issues for undisclosed vulnerabilities.
