# Troubleshooting

Structured fixes for common failures. Every error should tell you what to do next.

## Installer

### Docker is not running

```
✗ Docker is not running
  The Docker daemon is not responding.
  Start Docker Desktop and run this command again.
```

### Port 3010 is already in use

```
✗ Port 3010 is already in use
  kernel-api needs port 3010 to serve the public API.
  Stop the process using port 3010, or run docker compose down, then try again.
```

```bash
docker compose down
# or find process: netstat -ano | findstr :3010  (Windows)
```

### docker-compose.yml not found

Run the installer from the **payment-kernel repository root**, not a subdirectory.

---

## API errors

### `NO_RAILS_AVAILABLE` (503)

**Cause:** No adapter passed `GET /health`.

**Fix:**

```bash
docker compose ps
docker compose logs btcpay-adapter
docker compose logs lightning-adapter
docker compose logs p2p-oracle
```

Fill missing credentials in `.env`, then `docker compose restart`.

### `RAIL_UNAVAILABLE` (503)

**Cause:** Specific `railPreference` requested but adapter unhealthy.

**Fix:** Use `railPreference: "auto"` or fix that adapter's credentials.

### `401 UNAUTHORIZED` on kernel-api

**Cause:** `API_KEY` set but header missing or wrong.

**Fix:** Add `-H "X-API-Key: YOUR_KEY"` to requests.

### `PAYMENT_NOT_FOUND` (404)

**Cause:** Invalid payment ID or wrong environment/database.

**Fix:** Use `id` from create response; check you're hitting the same kernel instance.

---

## Bitcoin / BTCPay

| Symptom | Fix |
|---------|-----|
| No `bitcoin` in rails | Check `BTCPAY_*` env; `curl http://localhost:3002/health` |
| Empty address | Enable on-chain BTC payment method in BTCPay store |
| Payment not settling | Configure BTCPay webhook → `btcpay-adapter:3002/webhook` |
| HMAC failures in logs | Match `BTCPAY_WEBHOOK_SECRET` in BTCPay and `.env` |

```bash
docker compose logs btcpay-adapter
```

---

## Lightning / LND

| Symptom | Fix |
|---------|-----|
| Adapter unhealthy | Check `LND_REST_URL`, cert mount, macaroon |
| TLS certificate error | Copy correct `tls.cert` to `LND_CERT_DIR` |
| Wrong invoice amount | Update `SATS_PER_USD` |
| Invoice expired | Customer paid after `expiryMinutes` |

```bash
docker compose logs lightning-adapter
```

Test LND from host:

```bash
curl --cacert ./certs/tls.cert \
  -H "Grpc-Metadata-Macaroon: YOUR_MACAROON_HEX" \
  https://localhost:8080/v1/getinfo
```

---

## P2P / email

| Symptom | Fix |
|---------|-----|
| P2P rail missing | Set at least one of `CASHAPP_HANDLE`, `VENMO_HANDLE`, `ZELLE_EMAIL` |
| Email not confirming | Check IMAP creds; `docker compose logs email-bot` |
| Reference not found | Email must contain `Order-{reference}` |
| Amount mismatch | Email amount must match within $0.01 |
| 401 on /confirm | `CONFIRM_SECRET` must match in email-bot and p2p-oracle |

### Test /confirm manually

```bash
curl -X POST http://localhost:3001/confirm \
  -H "Authorization: Bearer YOUR_CONFIRM_SECRET" \
  -H "Content-Type: application/json" \
  -d '{"reference":"TEST-001","amount":1.00,"platform":"cashapp"}'
```

---

## Webhooks

| Symptom | Fix |
|---------|-----|
| No webhook received | `WEBHOOK_URL` empty in `.env` |
| Signature invalid | Use raw body for HMAC; check `WEBHOOK_SECRET` |
| Retries exhausted | Fix merchant endpoint; check router logs |

Router logs: `Webhook delivery failed after 3 attempts`

---

## Docker

```bash
# Service status
docker compose ps

# All logs
docker compose logs

# Restart everything
docker compose restart

# Clean rebuild
docker compose down
docker compose build --no-cache
docker compose up -d
```

### Volume corruption

Stop stack, backup volume, remove volume, restart (loses payment history):

```bash
docker compose down
docker volume rm payment-kernel_rail-router-data  # caution
docker compose up -d
```

---

## Settlement proofs

| Symptom | Fix |
|---------|-----|
| Missing signature | `KERNEL_PRIVATE_KEY` not set in rail-router |
| Verification fails | Wrong public key; key rotated after settlement |

---

## Getting help

1. Collect: `docker compose ps`, relevant logs, redacted `.env` keys (names only)  
2. Open a [GitHub Issue](https://github.com/MEF-works/payment-kernel/issues)  
3. Include rail enabled, error code, and steps to reproduce  
