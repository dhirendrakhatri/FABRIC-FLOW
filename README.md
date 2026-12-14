# FABRIC-FLOW Community Edition

Open-source fabric inventory and textile job-work software built for real-world
fabric trading, processing and reconciliation workflows.

## What it helps manage

- job workers and fabric qualities;
- grey fabric outward and processed fabric inward;
- fold-100 metre calculations and shrinkage reconciliation;
- challan settlement;
- process-bill checks;
- bulk entry from Excel;
- Excel statements, CSV balances and backups;
- owner/staff access and activity history.

## Release model

The first Community Edition is **single-business self-hosting**: one fresh
deployment and one fresh database for each business. Shared-database
multi-company hosting is not supported or claimed safe.

See [community/SELF_HOSTING.md](community/SELF_HOSTING.md) for installation.

## Development

Requirements: Node.js 22+ and npm.

```sh
npm install
npm run build:bulk
node cloud/build.mjs
node --test community/*.test.mjs
```

## Contributing

Useful contributions are welcome from developers, textile professionals and
students. Start with [CONTRIBUTING.md](CONTRIBUTING.md) and the open issues.

Please use fictional data in examples and tests. Do not submit customer,
supplier, employee, challan, invoice or production records from a real
business.

## Security

Read [SECURITY.md](SECURITY.md) before reporting vulnerabilities. Do not put
exploitable findings or secrets in public issues.

## License

First-party FABRIC-FLOW source in this Community Edition is released under the
[MIT License](LICENSE). Third-party components and assets remain under their
respective licenses; see [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) and
the license files included under `assets/`.
