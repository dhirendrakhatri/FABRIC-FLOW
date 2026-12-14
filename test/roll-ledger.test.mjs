import test from "node:test";
import assert from "node:assert/strict";
import { calculateBalances, metresToMillimetres, millimetresToMetres } from "../src/roll-ledger.mjs";

test("receipts, issues and adjustments track a roll", () => {
  const movements = [
    { id: "a", rollId: "R-001", type: "receive", millimetres: 100000 },
    { id: "b", rollId: "R-001", type: "issue", millimetres: 12500 },
    { id: "c", rollId: "R-001", type: "adjust-out", millimetres: 500 },
    { id: "d", rollId: "R-002", type: "receive", millimetres: 2000 },
  ];
  assert.deepEqual(calculateBalances(movements), { "R-001": 87000, "R-002": 2000 });
  assert.equal(movements[0].millimetres, 100000);
});

test("rejects duplicate event IDs", () => {
  assert.throws(() => calculateBalances([
    { id: "same", rollId: "R1", type: "receive", millimetres: 1000 },
    { id: "same", rollId: "R1", type: "issue", millimetres: 200 },
  ]), /Duplicate movement/);
});

test("prevents negative stock", () => {
  assert.throws(() => calculateBalances([
    { id: "1", rollId: "R1", type: "issue", millimetres: 1000 },
  ]), /Insufficient fabric/);
});

test("rejects zero, fractional and unsafe quantities", () => {
  for (const millimetres of [0, -1, 1.5, Number.MAX_SAFE_INTEGER + 1]) {
    assert.throws(() => calculateBalances([
      { id: "1", rollId: "R1", type: "receive", millimetres },
    ]));
  }
});

test("does not confuse roll IDs matching object prototype keys", () => {
  const balances = calculateBalances([
    { id: "1", rollId: "__proto__", type: "receive", millimetres: 1000 },
  ]);
  assert.equal(Object.hasOwn(balances, "__proto__"), true);
  assert.equal(balances["__proto__"], 1000);
});

test("rejects balance overflow", () => {
  assert.throws(() => calculateBalances([
    { id: "1", rollId: "R1", type: "receive", millimetres: Number.MAX_SAFE_INTEGER },
    { id: "2", rollId: "R1", type: "receive", millimetres: 1 },
  ]), /safe integer/);
});

test("converts metres without losing millimetre precision", () => {
  assert.equal(metresToMillimetres(2.5), 2500);
  assert.equal(millimetresToMetres(2500), 2.5);
  assert.throws(() => metresToMillimetres(1.0001));
});
