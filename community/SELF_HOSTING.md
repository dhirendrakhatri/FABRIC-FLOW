# Self-host FABRIC-FLOW Community Edition

This is the first standalone installation path: **one textile business, one
fresh Worker, one fresh D1 database**. Do not reuse another company's database.

## Requirements

- Node.js 22 or later.
- npm.
- A Cloudflare account.
- A clean Community Edition export generated from the private release process.

## 1. Build and verify the application

From the Community Edition project directory:

```sh
npm install
npm run build:bulk
node cloud/build.mjs
```

The cloud build installs its own runtime dependency and runs the included
application smoke check on Node 22+.

## 2. Create a fresh D1 database

Use Cloudflare Wrangler:

```sh
npx wrangler@latest d1 create fabric-flow-community
```

Wrangler prints the new database UUID. Configure the project with that UUID:

```sh
node community/configure.mjs --database-id=YOUR_D1_UUID
```

For a different database name, pass
`--database-name=your-lowercase-name`.

## 3. Create the first owner account

Generate a one-time bootstrap SQL file:

```sh
node community/provision.mjs --owner-email=owner@example.com
```

The command prints an activation token once. Keep it private. The generated
`bootstrap.sql` contains only the token's SHA-256 digest, not the raw token.

Initialize the **new remote** D1 database:

```sh
npx wrangler@latest d1 execute fabric-flow-community --remote --file=./bootstrap.sql
```

If you used a custom database name, use that name in the command.

## 4. Deploy

```sh
npx wrangler@latest deploy
```

After deployment, use the deployment hostname with the activation fragment
printed by the provision command:

```text
https://YOUR-WORKER/sign-in#activate=YOUR_ONE_TIME_TOKEN
```

Choose the owner's password on that page. The token expires after 24 hours.

## 5. First-use checks

- Sign in as the owner.
- Create a fictional job worker and fabric quality first.
- Record a small outward and inward transaction.
- Export an Excel statement and a backup.
- Create a test staff account and confirm staff cannot access owner-only backup.
- Delete the fictional records before entering business data.

## Security and operating rules

- Never commit `bootstrap.sql`, activation tokens, databases, exports or
  business records.
- Give every business its own database and deployment.
- Do not use this release as a shared multi-company SaaS.
- Keep backups outside the public repository.
- Review Cloudflare access, billing and retention settings for the installing
  business.
- Upgrade dependencies and rerun tests before production use.

The Community Edition remains pre-release until the security/license review
and fresh-install verification are complete.
