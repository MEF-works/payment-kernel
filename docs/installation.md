# Installation

The Sovereign Payment Kernel installs via **`create-sovereign-kernel`**, an interactive CLI that configures and starts the full Docker stack.

## Requirements

Checked automatically before any prompts:

| Check | Failure message action |
|-------|------------------------|
| Node.js ≥ 18 | Install from [nodejs.org](https://nodejs.org) |
| Docker running | Start Docker Desktop |
| `docker compose` v2 | Install Docker with Compose plugin |
| Port 3010 free | Stop conflicting process or `docker compose down` |
| `docker-compose.yml` in cwd or parent | Run from payment-kernel repo root |

## Run the installer

From the repository root:

```bash
npm install --prefix create-sovereign-kernel
npm run build --prefix create-sovereign-kernel
node create-sovereign-kernel/dist/index.js
```

Development mode (auto-reload):

```bash
npm run installer:dev
```

When published:

```bash
npx create-sovereign-kernel
```

## The five questions

### 1. Store name

- **Used for:** `merchant.name` in `sovereign.config.js`  
- **Validation:** 2–50 characters, alphanumeric and spaces  

### 2. Domain

- **Used for:** `merchant.domain`, documentation, future `KERNEL_DOMAIN`  
- **Validation:** Valid hostname, no `http://` prefix  
- **DNS:** Installer warns if domain does not resolve; install continues  

### 3. Payment rails (multi-select)

| Option | Default | Adapter |
|--------|---------|---------|
| Bitcoin (on-chain) | Selected | `btcpay-adapter` |
| Lightning Network | Selected | `lightning-adapter` |
| Cash App P2P | Off | `p2p-oracle` |
| Venmo P2P | Off | `p2p-oracle` |
| Zelle P2P | Off | `p2p-oracle` |

At least one rail must be selected.

### 4. P2P handles (conditional)

Shown only for selected P2P rails:

- Cash App: `$yourbusiness`  
- Venmo: `@yourbusiness`  
- Zelle: email or phone  

### 5. Webhook URL (optional)

- **Used for:** `WEBHOOK_URL` in `.env` and `webhooks.onPaymentSettled` in config  
- **Validation:** Valid `http://` or `https://` URL, or empty  

## Generated files

| File | Purpose |
|------|---------|
| `sovereign-keys.json` | Merchant ed25519 keypair — **back up immediately** |
| `sovereign.config.js` | Human-readable merchant + rail config |
| `.env` | Secrets and adapter credentials |

### Secrets generated automatically

| Variable | Description |
|----------|-------------|
| `KERNEL_PRIVATE_KEY` | 64-char hex ed25519 private key (settlement signing) |
| `WEBHOOK_SECRET` | HMAC secret for outbound merchant webhooks |
| `CONFIRM_SECRET` | Bearer token for email-bot → p2p-oracle `/confirm` |
| `API_KEY` | Optional `X-API-Key` for kernel-api |

Placeholder blanks are left for BTCPay, LND, and IMAP — fill these before accepting live payments.

## Docker startup

The installer runs:

```bash
docker compose pull
docker compose up -d
```

Compose file location is resolved from:

1. Current directory  
2. Parent directory  
3. Repository root (when run from monorepo)  

## Health checks

After containers start, the installer polls each service up to **30 times** every **2 seconds**:

| Service | URL |
|---------|-----|
| kernel-api | http://localhost:3010/health |
| rail-router | http://localhost:3000/health |
| btcpay-adapter | http://localhost:3002/health (if Bitcoin enabled) |
| lightning-adapter | http://localhost:3003/health (if Lightning enabled) |
| p2p-oracle | http://localhost:3001/health (if P2P enabled) |

Unhealthy adapters are reported with `docker compose logs <service>` guidance. Install **continues** — partial stacks are usable while you configure credentials.

## Success output

On completion you receive:

- Dashboard and API URLs  
- Generated `API_KEY`  
- Copy-paste `curl` example  
- Rail-specific “before going live” checklist  

## Manual installation

If you prefer not to use the installer:

```bash
cp .env.example .env
# Generate KERNEL_PRIVATE_KEY (64 hex chars), WEBHOOK_SECRET, CONFIRM_SECRET, API_KEY

# Edit sovereign.config.js for your merchant

docker compose up --build -d
```

Generate an ed25519 keypair:

```bash
openssl genpkey -algorithm ed25519 -outform DER | tail -c 32 | xxd -p -c 64
```

Store the result in `KERNEL_PRIVATE_KEY` and back up `sovereign-keys.json` manually.

## Upgrading

```bash
git pull
docker compose build
docker compose up -d
```

Preserve `sovereign-keys.json`, `.env`, and Docker volumes (`rail-router-data`, etc.).

See [Operations](operations.md).
