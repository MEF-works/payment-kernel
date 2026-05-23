# Operations

Production runbook for operating the Sovereign Payment Kernel.

## Pre-production checklist

- [ ] `sovereign-keys.json` backed up offline  
- [ ] `.env` secrets are strong random values (not defaults)  
- [ ] `API_KEY` set; kernel-api not publicly open without it  
- [ ] BTCPay, LND, IMAP credentials configured for enabled rails  
- [ ] BTCPay webhook points to adapter `/webhook`  
- [ ] LND `tls.cert` mounted; `SATS_PER_USD` current  
- [ ] `WEBHOOK_URL` uses HTTPS  
- [ ] Only port 3010 exposed (behind reverse proxy + TLS)  
- [ ] Docker volumes backed up  
- [ ] Test payment on each enabled rail  

## Deployment

### Initial deploy

```bash
git clone https://github.com/MEF-works/payment-kernel.git
cd payment-kernel
npx create-sovereign-kernel   # or manual .env setup
docker compose up -d
```

### Upgrade

```bash
git pull
docker compose build
docker compose up -d
```

Preserve volumes and config files.

### Rollback

```bash
git checkout <previous-tag>
docker compose build
docker compose up -d
```

SQLite schemas are forward-compatible in v1; test rollback in staging.

## Backup

| Data | Location | Priority |
|------|----------|----------|
| `sovereign-keys.json` | Host | Critical |
| `.env` | Host (encrypted) | Critical |
| `rail-router-data` volume | `payments.db` | High |
| Adapter volumes | Per-rail state | Medium |

```bash
docker run --rm -v payment-kernel_rail-router-data:/data -v $(pwd):/backup alpine \
  tar czf /backup/rail-router-backup.tar.gz /data
```

## Monitoring

### Health endpoints

| Service | URL |
|---------|-----|
| kernel-api | `GET /health` |
| rail-router | `GET /health` (internal) |
| btcpay-adapter | `GET /health` |
| lightning-adapter | `GET /health` |
| p2p-oracle | `GET /health` |

Automate checks every 60s. Alert on consecutive failures.

### Logs

```bash
docker compose logs -f kernel-api
docker compose logs -f rail-router
docker compose logs -f email-bot --tail 100
```

Structured JSON logs from email-bot and adapters.

### Key metrics (recommended)

- Payment create rate  
- Settlement rate by rail  
- Adapter health status  
- Webhook delivery failures (router logs)  
- Time-to-settle p50/p95  

## Reverse proxy

Example nginx snippet:

```nginx
server {
  listen 443 ssl;
  server_name pay.yourstore.com;

  location / {
    proxy_pass http://127.0.0.1:3010;
    proxy_set_header Host $host;
    proxy_set_header X-Real-IP $remote_addr;
  }
}
```

Set `KERNEL_DOMAIN=https://pay.yourstore.com` in `.env`.

## Scaling (v1 limits)

v1 targets **single merchant**, moderate volume:

- SQLite on router is sufficient for typical retail volume  
- For high throughput, plan Postgres migration (v2)  
- Run single replica per service — no horizontal scaling in v1  

## Incident response

| Incident | Action |
|----------|--------|
| Adapter unhealthy | `docker compose logs <adapter>`; verify credentials |
| No rails available | All adapters down — check Docker network |
| Webhook failures | Merchant endpoint down — payments still settle in kernel |
| Key compromise | Rotate `KERNEL_PRIVATE_KEY`; document proof gap |
| Stuck pending | Check expiry; verify rail actually received funds |

## Maintenance windows

1. Notify merchants if API downtime expected  
2. `docker compose stop`  
3. Backup volumes  
4. Upgrade / migrate  
5. `docker compose up -d`  
6. Verify health endpoints  
7. Test payment per rail  

## Related

- [Troubleshooting](troubleshooting.md)  
- [Security](security.md)  
- [Configuration](configuration.md)  
