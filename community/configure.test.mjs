import test from 'node:test';
import assert from 'node:assert/strict';
import { configureWrangler } from './configure.mjs';

const template = '{"database_name":"fabric-flow-community","database_id":"REPLACE_WITH_YOUR_D1_DATABASE_ID"}';

test('writes only a valid D1 UUID into the template', () => {
  const id = '123e4567-e89b-12d3-a456-426614174000';
  const config = configureWrangler(template, id);
  assert.match(config, new RegExp(id));
  assert.doesNotMatch(config, /REPLACE_WITH/);
});

test('rejects invalid D1 identifiers', () => {
  assert.throws(() => configureWrangler(template, 'production-db'), /D1 database UUID/);
});

test('accepts a safe custom database name', () => {
  const id = '123e4567-e89b-12d3-a456-426614174000';
  const config = configureWrangler(template, id, 'surat-fabric-flow');
  assert.match(config, /surat-fabric-flow/);
});
