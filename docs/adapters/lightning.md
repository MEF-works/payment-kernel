# Lightning adapter (LND)

The **lightning-adapter** wraps an [LND](https://github.com/lightningnetwork/lnd) node via REST API for BOLT11 invoices.

| Property | Value |
|----------|-------|
| Service | `lightning-adapter` |
| Port | 3003 |
| Router rail name | `lightning` |
| Confirmation | Router polling (5s) |

## Prerequisites

- LND node with REST enabled  
- Invoice macaroon (hex-encoded)  
- `tls.cert` from LND data directory  

## Environment variables

```bash
LND_REST_URL=https://lnd-host:8080
LND_MACAROON_HEX=0201036c6e64...
LND_TLS_CERT_PATH=/certs/tls.cert
LND_CERT_DIR=./certs          # host path mounted read-only
SATS_PER_USD=1500             # update regularly for USD pricing
ROUTER_URL=http://rail-router:3000
DB_PATH=/data/lightning.db
PORT=3003
```

## TLS certificate

Mount LND's `tls.cert` into the container:

```yaml
volumes:
  - ${LND_CERT_DIR:-./certs}:/certs:ro
```

The adapter loads the cert as CA — **`rejectUnauthorized` is never disabled**.

## USD to sats

For `currency: "USD"`, amount converts via:

```
amountSats = round(amount * SATS_PER_USD)
```

Update `SATS_PER_USD` as the BTC/USD rate changes, or automate externally (v2).

For `currency: "SATS"`, amount is used directly. For `BTC`, amount × 100,000,000.

## Payment flow

1. Router `POST /payment-request`  
2. Adapter `POST /v1/invoices` on LND  
3. Returns BOLT11 `invoice` + `payment_hash` as `railPaymentId`  
4. Customer pays invoice  
5. Router polls `GET /v1/invoice/{hash}` until `SETTLED`  

## Status mapping

| LND state | Kernel status |
|-----------|---------------|
| `OPEN` | `pending` (or `expired` if past `expires_at`) |
| `ACCEPTED` | `confirming` |
| `SETTLED` | `settled` |
| `CANCELED` | `failed` |

Expired OPEN invoices return `expired` based on client-side `expires_at` check.

## Public payment fields

```json
{
  "invoice": "lnbc1...",
  "amountSats": 73500
}
```

## Settlement proof

`railTxId` contains the payment preimage (hex) when settled.

## Troubleshooting

| Symptom | Action |
|---------|--------|
| TLS errors | Verify `tls.cert` matches LND node |
| 401/403 | Check macaroon has invoice permissions |
| Wrong sats amount | Update `SATS_PER_USD` |
| Invoice expired | Customer must pay before `expiryMinutes` |

```bash
docker compose logs lightning-adapter
```

## Security

- Use a **restricted** macaroon (invoice-only, not admin)  
- Do not expose LND REST to the public internet  
- Keep macaroon out of git — `.env` only  
