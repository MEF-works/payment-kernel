# Webhooks

The kernel delivers **outbound webhooks** to your application when payments reach terminal states. Adapters use a separate **inbound** path to notify the router.

## Outbound merchant webhooks

### Configuration

```bash
WEBHOOK_URL=https://yourapp.com/webhooks/payment
WEBHOOK_SECRET=your-32-byte-hex-secret
```

Set in `.env`. Router reads these at settlement time.

### Event: `payment.settled`

Delivered when a payment reaches `settled` status.

**Method:** `POST`  
**URL:** `WEBHOOK_URL`  
**Content-Type:** `application/json`

**Headers:**

```
X-Kernel-Signature: <hmac-sha256-hex-of-body>
```

**Body:**

```json
{
  "event": "payment.settled",
  "payment": {
    "id": "uuid",
    "status": "settled",
    "amount": 49,
    "currency": "USD",
    "reference": "ORDER-1234",
    "settledRail": "lightning",
    "settledAt": 1710001000000,
    "settlementProof": {
      "paymentId": "uuid",
      "railUsed": "lightning",
      "amount": 49,
      "currency": "USD",
      "settledAt": 1710001000000,
      "railTxId": "...",
      "signature": "..."
    },
    "rails": { ... },
    "createdAt": 1710000000000,
    "expiresAt": 1710001800000
  },
  "timestamp": 1710001000123
}
```

### Signature verification

HMAC-SHA256 of the **raw request body** using `WEBHOOK_SECRET`.

**Node.js:**

```javascript
import { createHmac, timingSafeEqual } from 'crypto';

function verifyKernelWebhook(rawBody, signatureHeader, secret) {
  const expected = createHmac('sha256', secret).update(rawBody).digest('hex');
  const provided = signatureHeader.replace(/^sha256=/, '');
  return timingSafeEqual(Buffer.from(expected, 'hex'), Buffer.from(provided, 'hex'));
}
```

**SDK:**

```javascript
const event = kernel.verifyEvent(rawBody, req.headers['sovereign-signature']);
if (event?.type === 'payment.settled') {
  fulfillOrder(event.data.reference);
}
```

### Retry policy

| Setting | Value |
|---------|-------|
| Max attempts | 3 |
| Backoff | Exponential (1s, 2s, 4s) |
| Failure handling | Logged; payment remains settled in kernel |

Your endpoint should be **idempotent** — use `payment.id` or `reference` as the idempotency key.

### Verify endpoint

`POST /v1/webhook/verify` on kernel-api validates signatures without processing business logic. See [API reference](api.md).

## Inbound adapter webhooks (router)

Adapters push events to the **internal** router:

```
POST http://rail-router:3000/payment/:kernelPaymentId/webhook
```

```json
{
  "railName": "p2p",
  "railPaymentId": "adapter-specific-id",
  "status": "settled"
}
```

| `railName` | Source |
|------------|--------|
| `bitcoin` | btcpay-adapter |
| `lightning` | (poll-only in v1) |
| `p2p` | p2p-oracle |

Not authenticated with `API_KEY` — internal Docker network only.

## BTCPay inbound webhooks

BTCPay Server → **btcpay-adapter** (not your app):

```
POST http://btcpay-adapter:3002/webhook
Header: BTCPay-Sig: sha256=<hmac>
```

Adapter verifies HMAC, maps `invoiceId` → `kernelPaymentId`, forwards to router.

**Always returns HTTP 200** to BTCPay even on verification failure (logged internally).

## P2P confirmation path

Not a merchant webhook — internal flow:

```
email-bot  →  POST p2p-oracle/confirm  →  POST rail-router webhook
```

**`/confirm` body:**

```json
{
  "reference": "ORDER-1234",
  "amount": 49.00,
  "platform": "cashapp"
}
```

**Auth:** `Authorization: Bearer <CONFIRM_SECRET>`

## Best practices

1. Respond `200` within 5 seconds  
2. Verify signature before trusting body  
3. Fulfill orders idempotently  
4. Store `settlementProof` for disputes  
5. Use HTTPS in production for `WEBHOOK_URL`  
