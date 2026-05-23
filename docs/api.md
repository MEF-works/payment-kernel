# API reference

The public API is served by **kernel-api** on port **3010**. Integrate via HTTP or the **`SovereignKernel`** SDK.

Base URL: `http://localhost:3010` (development) or your production `KERNEL_DOMAIN`.

## Authentication

When `API_KEY` is set in `.env`, all requests require:

```
X-API-Key: <your-api-key>
```

If `API_KEY` is unset, no API key is required (development only).

## Endpoints

### `POST /v1/payment`

Create a multi-rail payment request.

**Request body:**

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `amount` | number | Yes | Payment amount |
| `currency` | string | Yes | `USD`, `BTC`, or `SATS` |
| `reference` | string | Yes | Your order ID (use in P2P email notes as `Order-{reference}`) |
| `railPreference` | string | No | `auto`, `bitcoin`, `lightning`, `p2p` (default `auto`) |
| `expiryMinutes` | number | No | Default `30` |

**Example:**

```bash
curl -X POST http://localhost:3010/v1/payment \
  -H "Content-Type: application/json" \
  -H "X-API-Key: YOUR_API_KEY" \
  -d '{
    "amount": 49.00,
    "currency": "USD",
    "reference": "ORDER-1234",
    "railPreference": "auto"
  }'
```

**Response `201`:**

```json
{
  "id": "550e8400-e29b-41d4-a716-446655440000",
  "status": "pending",
  "amount": 49,
  "currency": "USD",
  "reference": "ORDER-1234",
  "createdAt": 1710000000000,
  "expiresAt": 1710001800000,
  "pollUrl": "http://localhost:3010/v1/payment/550e8400-e29b-41d4-a716-446655440000/status",
  "rails": {
    "bitcoin": {
      "address": "bc1q...",
      "amountBTC": "0.00052000",
      "amountSats": 52000
    },
    "lightning": {
      "invoice": "lnbc...",
      "amountSats": 73500
    },
    "cashapp": {
      "handle": "$merchant",
      "amount": 49,
      "deeplink": "cashapp://..."
    }
  }
}
```

Only rails with healthy adapters appear in `rails`.

---

### `GET /v1/payment/:id`

Retrieve full payment object including settlement proof when settled.

**Response `200`:** Same shape as create response, plus optional:

| Field | When present |
|-------|--------------|
| `settledRail` | After settlement (`bitcoin`, `lightning`, `p2p`) |
| `settledAt` | Unix ms timestamp |
| `settlementProof` | Signed proof object |

---

### `GET /v1/payment/:id/status`

Lightweight status poll for frontends.

**Response `200`:**

```json
{
  "id": "550e8400-e29b-41d4-a716-446655440000",
  "status": "pending",
  "settledRail": null,
  "settledAt": null
}
```

| Status | Meaning |
|--------|---------|
| `pending` | Awaiting payment |
| `confirming` | Payment detected, verifying |
| `settled` | Complete |
| `expired` | Past `expiresAt` |
| `failed` | Rail reported failure |

---

### `POST /v1/webhook/verify`

Verify an inbound webhook signature (utility for your backend).

**Headers:** `Sovereign-Signature: <hmac-hex>`

**Body:** Raw webhook JSON (same format router sends to `WEBHOOK_URL`)

**Response:**

```json
{
  "valid": true,
  "event": {
    "type": "payment.settled",
    "data": { ... }
  }
}
```

---

### `GET /health`

```json
{ "healthy": true, "service": "kernel-api" }
```

---

### `GET /dashboard`

Minimal HTML status page.

## Settlement proof

Present when `status` is `settled`:

```json
{
  "paymentId": "550e8400-...",
  "railUsed": "lightning",
  "amount": 49,
  "currency": "USD",
  "settledAt": 1710001000000,
  "railTxId": "abc123...",
  "signature": "base64..."
}
```

`signature` is ed25519 over a canonical JSON payload, signed by `KERNEL_PRIVATE_KEY`.

## Error responses

kernel-api returns router errors proxied as JSON:

```json
{
  "error": "NO_RAILS_AVAILABLE",
  "message": "No healthy payment rails available"
}
```

| Code | HTTP | Meaning |
|------|------|---------|
| `NO_RAILS_AVAILABLE` | 503 | No healthy adapters |
| `RAIL_UNAVAILABLE` | 503 | Requested rail down |
| `PAYMENT_NOT_FOUND` | 404 | Unknown payment ID |
| `INVALID_REQUEST` | 400 | Bad input |

## SDK

Package: `sovereign-kernel` (from `kernel-api/sdk`).

```typescript
import { SovereignKernel } from 'sovereign-kernel';

const kernel = new SovereignKernel({
  apiUrl: 'http://localhost:3010',
  apiKey: process.env.API_KEY,
  webhookSecret: process.env.WEBHOOK_SECRET,
});
```

### `createPayment(params)`

Returns `PublicPaymentObject` with `pollUrl`.

### `getPaymentStatus(paymentId)`

Returns status string only: `pending` | `confirming` | `settled` | `expired` | `failed`.

### `verifyEvent(payload, signature)`

Returns typed `KernelEvent` or `null`. **Never throws.**

```typescript
type KernelEvent =
  | { type: 'payment.settled'; data: PublicPaymentObject }
  | { type: 'payment.expired'; data: { id: string; reference: string } }
  | { type: 'payment.failed'; data: { id: string; reference: string; reason: string } };
```

## Internal router API

Not for external use. Documented for operators and adapter authors.

| Method | Path | Purpose |
|--------|------|---------|
| `POST` | `/payment` | Create payment (kernel-api proxies here) |
| `GET` | `/payment/:id` | Get payment |
| `GET` | `/payment/:id/status` | Status only |
| `POST` | `/payment/:id/webhook` | Adapter push events |

Adapter webhook body:

```json
{
  "railName": "bitcoin",
  "railPaymentId": "invoice-id",
  "status": "settled"
}
```

See [Webhooks](webhooks.md) and [Adapter contract](adapters/README.md).
