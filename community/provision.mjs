import { createHash, randomBytes } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const projectRoot = resolve(fileURLToPath(new URL('..', import.meta.url)));

export function normalizeOwnerEmail(value) {
  const email = String(value ?? '').trim().toLowerCase();
  if (email.length > 120 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new Error('Enter a valid owner email address.');
  }
  return email;
}

export function sqlString(value) {
  return "'" + String(value).replaceAll("'", "''") + "'";
}

export function createBootstrapSql({
  schema,
  ownerEmail,
  activationToken,
  expiresAt = Date.now() + 24 * 60 * 60 * 1000
}) {
  const email = normalizeOwnerEmail(ownerEmail);
  if (typeof schema !== 'string' || !schema.includes('CREATE TABLE auth')) {
    throw new Error('Expected the FABRIC-FLOW schema with an auth table.');
  }
  if (!activationToken || String(activationToken).length < 24) {
    throw new Error('Activation token must contain at least 24 characters.');
  }
  if (!Number.isSafeInteger(expiresAt) || expiresAt <= Date.now()) {
    throw new Error('Activation expiry must be in the future.');
  }
  const digest = createHash('sha256').update(String(activationToken)).digest('hex');
  return schema.trim() + '\n\n' +
    'INSERT INTO auth (email, digest, salt, expires) VALUES (' +
    [sqlString(email), sqlString(digest), 'NULL', String(expiresAt)].join(', ') +
    ');\n';
}

function argument(name) {
  const prefix = '--' + name + '=';
  const item = process.argv.slice(2).find(value => value.startsWith(prefix));
  return item ? item.slice(prefix.length) : null;
}

function run() {
  const ownerEmail = argument('owner-email');
  if (!ownerEmail) throw new Error('Usage: node community/provision.mjs --owner-email=owner@example.com [--out=bootstrap.sql]');
  const schemaPath = resolve(projectRoot, 'cloud/schema.sql');
  if (!existsSync(schemaPath)) throw new Error('cloud/schema.sql is missing.');
  const outputPath = resolve(projectRoot, argument('out') || 'bootstrap.sql');
  if (!outputPath.startsWith(projectRoot + '/')) throw new Error('Output must stay inside the project directory.');
  const activationToken = randomBytes(32).toString('base64url');
  const sql = createBootstrapSql({
    schema: readFileSync(schemaPath, 'utf8'),
    ownerEmail,
    activationToken
  });
  writeFileSync(outputPath, sql, { flag: 'wx', mode: 0o600 });
  console.log('Created ' + outputPath);
  console.log('Owner: ' + normalizeOwnerEmail(ownerEmail));
  console.log('Activation token (shown once; do not commit it):');
  console.log(activationToken);
  console.log('After deployment, open: https://YOUR-WORKER/sign-in#activate=' + activationToken);
}

const entry = process.argv[1] && resolve(process.argv[1]);
if (entry === fileURLToPath(import.meta.url)) {
  try { run(); } catch (error) {
    console.error('SETUP BLOCKED:', error.message);
    process.exitCode = 1;
  }
}
