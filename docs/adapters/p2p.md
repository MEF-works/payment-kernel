# P2P adapter (email oracle)

The **p2p-oracle** generates Cash App, Venmo, and Zelle payment instructions and maps email confirmations to kernel payments. The **email-bot** is a separate sidecar that watches IMAP — it does not parse emails inside the adapter.

| Property | Value |
|----------|-------|
| Service | `p2p-oracle` |
| Port | 3001 |
| Router rail name | `p2p` |
| Confirmation | email-bot → `/confirm` → router |

## Architecture

```
Customer pays via Cash App / Venmo / Zelle
        ↓
Payment notification email → IMAP inbox
        ↓
email-bot (parser.js) — unchanged IMAP logic
        ↓
POST p2p-oracle/confirm  (Bearer CONFIRM_SECRET)
        ↓
POST rail-router/payment/:id/webhook
```

## Environment variables

### p2p-oracle

```bash
CASHAPP_HANDLE=$yourbusiness
VENMO_HANDLE=@yourbusiness
ZELLE_EMAIL=pay@yourstore.com
CONFIRM_SECRET=shared-secret-with-email-bot
ROUTER_URL=http://rail-router:3000
DB_PATH=/data/p2p-oracle.db
PORT=3001
```

### email-bot

```bash
P2P_ORACLE_URL=http://p2p-oracle:3001
CONFIRM_SECRET=same-as-above
IMAP_HOST=imap.gmail.com
IMAP_USER=payments@yourstore.com
IMAP_PASSWORD=app-password
IMAP_MAILBOX=INBOX
POLL_INTERVAL_SEC=60
ALLOWED_SENDERS=cash.app@square.com,payments@venmo.com  # optional
```

## Reference format (critical)

The email parser (`reup-email-bot-master/parser.js`) extracts order IDs matching:

```
Order-{reference}
```

If your API `reference` is `ORDER-1234`, the customer payment note must include **`Order-ORDER-1234`**.

Venmo deeplinks embed this note automatically. Cash App customers may need manual note entry.

## Deeplinks

| Platform | Format |
|----------|--------|
| Cash App | `cashapp://cash.app/pay/{handle}?amount={amount}&currency=USD` |
| Venmo | `venmo://paycharge?txn=pay&recipients={handle}&amount={amount}&note=Order-{reference}` |
| Zelle | Handle + amount only (no deeplink) |

## POST /confirm (email-bot only)

**Not** part of the public adapter contract. Internal only.

```http
POST /confirm
Authorization: Bearer <CONFIRM_SECRET>
Content-Type: application/json

{
  "reference": "ORDER-1234",
  "amount": 49.00,
  "platform": "cashapp"
}
```

| Behavior | Response |
|----------|----------|
| Unknown reference | `200` + log (no retry storm) |
| Amount mismatch | `200` + log |
| Expired payment | `200` + log |
| Duplicate confirm | `200` idempotent |
| Success | `200` + router webhook |

## Public payment fields

Router merges `railName: "p2p"` into:

```json
{
  "cashapp": { "handle": "$...", "amount": 49, "deeplink": "...", "pollToken": "..." },
  "venmo": { ... },
  "zelle": { "handle": "...", "amount": 49 }
}
```

`pollToken` is for optional client-side status UX.

## Amount validation

Email confirmation must match payment amount within **$0.01**.

## Troubleshooting

| Symptom | Action |
|---------|--------|
| Email not detected | Check `ALLOWED_SENDERS`, IMAP credentials |
| Reference not matched | Verify `Order-{reference}` in email |
| 401 on /confirm | `CONFIRM_SECRET` mismatch between bot and oracle |
| P2P rail missing | At least one handle env var required for `/health` |

```bash
docker compose logs email-bot
docker compose logs p2p-oracle
```

## Replacing the email bot

The bot is **optional and replaceable**. Any service that calls `POST /confirm` with the correct body and auth can confirm P2P payments.

See `reup-email-bot-master/README.md` for parser extension notes.
