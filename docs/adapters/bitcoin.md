# Bitcoin adapter (BTCPay)

The **btcpay-adapter** wraps [BTCPay Server](https://btcpayserver.org/) Greenfield API for on-chain Bitcoin payments.

| Property | Value |
|----------|-------|
| Service | `btcpay-adapter` |
| Port | 3002 |
| Router rail name | `bitcoin` |
| Confirmation | BTCPay webhook + router polling |

## Prerequisites

- BTCPay Server instance (self-hosted or existing)
- Store-scoped Greenfield API key
- Webhook configured to point at this adapter

## Environment variables

```bash
BTCPAY_URL=https://your-btcpay.example.com
BTCPAY_STORE_ID=your-store-id
BTCPAY_API_KEY=your-greenfield-api-key
BTCPAY_WEBHOOK_SECRET=shared-webhook-secret
ROUTER_URL=http://rail-router:3000
DB_PATH=/data/btcpay.db
PORT=3002
```

## BTCPay webhook setup

1. In BTCPay Server → Store → Webhooks  
2. URL: `https://your-domain/webhook` → reverse proxy to `btcpay-adapter:3002/webhook`  
3. Secret: same as `BTCPAY_WEBHOOK_SECRET`  
4. Events: enable **Invoice settled**  

The adapter:

1. Verifies `BTCPay-Sig` HMAC  
2. On `InvoiceSettled`, marks local state settled  
3. Forwards to router: `{ railName: "bitcoin", status: "settled" }`  

**Always returns HTTP 200** to BTCPay.

## Payment flow

1. Router `POST /payment-request`  
2. Adapter creates BTCPay invoice via Greenfield API  
3. Fetches on-chain payment method → returns address + BTC amount  
4. Customer pays on-chain  
5. BTCPay detects payment → webhook → adapter → router  
6. Router polls as backup every 5s  

## Status mapping

| BTCPay | Kernel |
|--------|--------|
| `New` | `pending` |
| `Processing` | `confirming` |
| `Settled` | `settled` |
| `Expired` | `expired` |
| `Invalid` | `failed` |

## Public payment fields

Merged into `payment.rails.bitcoin`:

```json
{
  "address": "bc1q...",
  "amountBTC": "0.00052000",
  "amountSats": 52000
}
```

## Troubleshooting

| Symptom | Action |
|---------|--------|
| `/health` unhealthy | Check `BTCPAY_URL` reachable from container |
| No address in response | Verify store has BTC on-chain payment method |
| Webhook not settling | Check `BTCPAY_WEBHOOK_SECRET`, BTCPay webhook logs |
| `docker compose logs btcpay-adapter` | Adapter-side errors |

## API timeouts

BTCPay upstream calls use a **10 second** timeout (BTCPay can be slow).
