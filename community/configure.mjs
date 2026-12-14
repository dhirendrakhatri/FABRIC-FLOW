import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const projectRoot = resolve(fileURLToPath(new URL('..', import.meta.url)));

export function configureWrangler(template, databaseId, databaseName = 'fabric-flow-community') {
  const id = String(databaseId ?? '').trim().toLowerCase();
  const name = String(databaseName ?? '').trim();
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(id)) {
    throw new Error('Enter the D1 database UUID returned by Wrangler.');
  }
  if (!/^[a-z0-9][a-z0-9-]{1,62}$/.test(name)) {
    throw new Error('Database name must use lowercase letters, numbers and hyphens.');
  }
  if (!template.includes('REPLACE_WITH_YOUR_D1_DATABASE_ID')) {
    throw new Error('Wrangler template is missing the database placeholder.');
  }
  return template
    .replaceAll('REPLACE_WITH_YOUR_D1_DATABASE_ID', id)
    .replace(/("database_name"\s*:\s*)"fabric-flow-community"/, '$1' + JSON.stringify(name));
}

function argument(name) {
  const prefix = '--' + name + '=';
  const item = process.argv.slice(2).find(value => value.startsWith(prefix));
  return item ? item.slice(prefix.length) : null;
}

function run() {
  const databaseId = argument('database-id');
  if (!databaseId) throw new Error('Usage: node community/configure.mjs --database-id=<D1 UUID> [--database-name=fabric-flow-community]');
  const template = readFileSync(resolve(projectRoot, 'community/wrangler.example.jsonc'), 'utf8');
  const output = resolve(projectRoot, 'wrangler.jsonc');
  writeFileSync(output, configureWrangler(template, databaseId, argument('database-name') || undefined));
  console.log('Configured wrangler.jsonc for a fresh Community Edition database.');
}

const entry = process.argv[1] && resolve(process.argv[1]);
if (entry === fileURLToPath(import.meta.url)) {
  try { run(); } catch (error) {
    console.error('SETUP BLOCKED:', error.message);
    process.exitCode = 1;
  }
}
