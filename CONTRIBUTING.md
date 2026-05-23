# Contributing

Thank you for contributing to the Sovereign Payment Kernel.

## Before you start

1. Read [Architecture](docs/architecture.md) and [Development](docs/development.md)  
2. Open an issue for large changes before significant PRs  
3. Keep PRs focused — one concern per pull request  

## Development setup

```bash
git clone https://github.com/MEF-works/payment-kernel.git
cd payment-kernel
npm run router:build
docker compose up --build
```

## Code standards

- TypeScript strict mode for all new services  
- Explicit return types on exported functions  
- Typed errors — no `throw "string"`  
- Match existing file structure; avoid drive-by refactors  
- Adapter contract changes require docs updates in `docs/adapters/`  

## Commit messages

Use clear, imperative subjects:

```
Add health retry backoff to btcpay adapter
Fix p2p reference lookup for hyphenated order IDs
Document LND macaroon permissions
```

## Pull request checklist

- [ ] Builds with `npm run build` in affected packages  
- [ ] Docker compose still starts (`docker compose config`)  
- [ ] Documentation updated if behavior changes  
- [ ] No secrets in commits  
- [ ] No unrelated file changes  

## Security

Do not open public issues for vulnerabilities. Use GitHub Security Advisories or contact maintainers privately.

## License

By contributing, you agree your contributions are licensed under the same terms as the project.
