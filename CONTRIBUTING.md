# Contributing to FABRIC-FLOW

FABRIC-FLOW is an open-source fabric inventory and textile job-work project.
We welcome useful contributions from developers, textile professionals,
students and documentation contributors.

## Before you start

1. Pick an open issue or open a short proposal for a new idea.
2. Comment that you would like to work on it so work is not duplicated.
3. Fork the public repository and create a focused branch.
4. Keep business data fictional. Never submit real customer, supplier,
   employee, challan, invoice or production records.
5. Add or update tests where behavior changes.
6. Open one focused pull request with a clear explanation and test evidence.

## What makes a good contribution

Good contributions solve a real problem, are reviewable, and improve the
software for textile businesses. Documentation, translations, accessibility,
tests, installation improvements and bug fixes are welcome alongside code.

Do not split one logical change into many tiny pull requests to inflate
activity. Automated, duplicate, generated or low-value pull requests may be
closed without merge.

## Development checks

Use Node.js 22 or later.

```sh
npm install
npm run build:bulk
node cloud/build.mjs
node --test community/*.test.mjs
```

The Community Edition is designed for one business per fresh installation and
database. Do not add shared-database multi-tenancy without a security design,
authorization tests and maintainer agreement.

## Pull request checklist

- The change addresses a real issue or clearly explained need.
- No secrets or real business data are included.
- Existing behavior still passes tests.
- New behavior has appropriate tests or reproducible manual verification.
- Third-party code/assets include the required license notice.
- The PR is focused enough to review independently.

By submitting a contribution, you agree that your contribution may be
distributed under the repository's MIT license.
