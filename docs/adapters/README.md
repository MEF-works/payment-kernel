# Adapter contract

Every rail adapter is a **standalone Docker service** implementing the same HTTP interface. The rail router discovers adapters via environment variables and proxies all calls.

## Discovery

| Env var (router) | Adapter | Default URL |
|------------------|---------|-------------|
| `ADAPTER_BITCOIN_URL` | btcpay-adapter | `http://btcpay-adapter:3002` |
| `ADAPTER_LIGHTNING_URL` | lightning-adapter | `http://lightning-adapter:3003` |
| `ADAPTER_P2P_URL` | p2p-oracle | `http://p2p-oracle:3001` |

If an adapter is down, `GET /health` fails and the router **silently skips** that rail.

## HTTP interface

### `GET /health`

**Response:**

```json
{
  "healthy": true,
  "latencyMs": 12,
  "lastChecked": 1710000000000,
  "reason": "optional if unhealthy"
}
```

Router treats `healthy: false` as unavailable.

---

### `POST /payment-request`

**Request body:**

```json
{
  "kernelPaymentId": "uuid-from-router",
  "amount": 49.00,
  "currency": "USD",
  "reference": "ORDER-1234",
  "expiryMinutes": 30
}
```

**Response (router-normalized shape):**

```json
{
  "railName": "bitcoin",
  "railPaymentId": "adapter-internal-id",
  "railType": "onchain",
  "data": { }
}
```

| `railName` | Adapter |
|------------|---------|
| `bitcoin` | btcpay-adapter |
| `lightning` | lightning-adapter |
| `p2p` | p2p-oracle |

`data` contents are merged into the public `PaymentObject.rails` field.

---

### `GET /payment/:railPaymentId/status`

**Response:**

```json
{ "status": "pending" }
```

| Status | Meaning |
|--------|---------|
| `pending` | Awaiting payment |
| `confirming` | Detected, not final |
| `settled` | Paid |
| `expired` | Timed out |
| `failed` | Error / cancelled |

---

### `GET /payment/:railPaymentId/proof`

**Response `200` (settled only):**

```json
{
  "paymentId": "kernel-payment-uuid",
  "railUsed": "bitcoin",
  "amount": 49,
  "currency": "USD",
  "settledAt": 1710001000000,
  "railTxId": "on-chain-txid-or-preimage",
  "signature": ""
}
```

Adapter returns **unsigned** proof; router signs with `KERNEL_PRIVATE_KEY`.

**Response `404`:** Not yet settled.

## TypeScript interface (reference)

```typescript
interface RailAdapter {
  name: string;
  railType: 'onchain' | 'lightning' | 'p2p' | 'stablecoin';
  health(): Promise<HealthStatus>;
  createPaymentRequest(params: PaymentParams): Promise<RailPaymentRequest>;
  getPaymentStatus(railPaymentId: string): Promise<PaymentStatus>;
  getSettlementProof(railPaymentId: string): Promise<SettlementProof>;
}
```

In production, the router uses HTTP proxying — not in-process implementations.

## Adapter-specific endpoints

Some adapters expose **additional** routes not called by the router:

| Adapter | Extra endpoint | Purpose |
|---------|----------------|---------|
| btcpay-adapter | `POST /webhook` | BTCPay Server events |
| p2p-oracle | `POST /confirm` | Email bot confirmations |

## Implementing a new adapter

1. Create `adapters/your-rail/` with the standard file layout  
2. Implement the four HTTP endpoints  
3. Store `kernelPaymentId` ↔ rail ID mapping in SQLite  
4. Add service to `docker-compose.yml`  
5. Set `ADAPTER_*_URL` on rail-router  

## Rail guides

- [Bitcoin (BTCPay)](bitcoin.md)  
- [Lightning (LND)](lightning.md)  
- [P2P (email oracle)](p2p.md)  
