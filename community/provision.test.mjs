import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createBootstrapSql, normalizeOwnerEmail, sqlString } from './provision.mjs';

const schema = 'CREATE TABLE auth (email TEXT PRIMARY KEY, digest TEXT NOT NULL, salt TEXT, expires INTEGER);';

test('normalizes an owner email without accepting non-email usernames', () => {
  assert.equal(normalizeOwnerEmail(' Owner@Example.COM '), 'owner@example.com');
  assert.throws(() => normalizeOwnerEmail('staff-name'), /valid owner email/);
});

test('escapes SQL strings', () => {
  assert.equal(sqlString("o'connor@example.com"), "'o''connor@example.com'");
});

test('bootstrap stores only the activation digest and a null owner salt', () => {
  const token = 'abcdefghijklmnopqrstuvwxyz123456';
  const expiresAt = Date.now() + 60_000;
  const sql = createBootstrapSql({
    schema,
    ownerEmail:'owner@example.com',
    activationToken:token,
    expiresAt
  });
  const digest = createHash('sha256').update(token).digest('hex');
  assert.match(sql, new RegExp(digest));
  assert.doesNotMatch(sql, new RegExp(token));
  assert.match(sql, /owner@example\.com/);
  assert.match(sql, /NULL/);
  assert.match(sql, new RegExp(String(expiresAt)));
});

test('rejects weak token and expired activation', () => {
  assert.throws(() => createBootstrapSql({
    schema, ownerEmail:'owner@example.com', activationToken:'short',
    expiresAt:Date.now()+60_000
  }), /at least 24/);
  assert.throws(() => createBootstrapSql({
    schema, ownerEmail:'owner@example.com',
    activationToken:'abcdefghijklmnopqrstuvwxyz123456',
    expiresAt:Date.now()-1
  }), /future/);
});
