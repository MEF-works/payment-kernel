# Sovereign Payment Kernel — Documentation

Welcome to the documentation for the Sovereign Payment Kernel: a self-hostable payment operating system for Bitcoin, Lightning, and P2P rails.

## Start here

| If you want to… | Read |
|-----------------|------|
| Run the kernel for the first time | [Getting started](getting-started.md) |
| Use the interactive installer | [Installation](installation.md) |
| Integrate payments in your app | [API reference](api.md) |
| Receive settlement notifications | [Webhooks](webhooks.md) |
| Configure BTCPay, LND, or P2P | [Adapters](adapters/README.md) |
| Deploy to production | [Operations](operations.md) |
| Fix something broken | [Troubleshooting](troubleshooting.md) |

## Core concepts

- **Kernel** — The full stack (router + adapters + API) running on your infrastructure  
- **Rail** — A payment method (Bitcoin, Lightning, Cash App, etc.)  
- **Adapter** — A Docker service that speaks to one rail and implements a standard HTTP contract  
- **Rail router** — Internal orchestrator; developers call `kernel-api`, not the router directly  
- **Settlement proof** — Cryptographically signed record that a payment settled on a specific rail  

## Document map

### Guides

- [Getting started](getting-started.md) — Prerequisites, first payment, verification  
- [Installation](installation.md) — `create-sovereign-kernel` walkthrough  
- [Configuration](configuration.md) — `sovereign.config.js` and environment variables  
- [Architecture](architecture.md) — Layers, data flow, state machine  

### Reference

- [API reference](api.md) — Public HTTP API and SDK  
- [Webhooks](webhooks.md) — Outbound events and signature verification  
- [Adapter contract](adapters/README.md) — HTTP interface all adapters implement  

### Adapters

- [Bitcoin (BTCPay)](adapters/bitcoin.md)  
- [Lightning (LND)](adapters/lightning.md)  
- [P2P (email oracle)](adapters/p2p.md)  

### Operations

- [Security](security.md) — Keys, secrets, network boundaries  
- [Development](development.md) — Local build, test, extend  
- [Operations](operations.md) — Backup, upgrades, monitoring  
- [Troubleshooting](troubleshooting.md) — Errors and fixes  

## Version

Documentation matches kernel **v1.0.0** (single-merchant, self-hosted, settlement signing in router).
