/**
 * A dependency-free, immutable fabric-roll movement ledger.
 * Quantities are integer millimetres to avoid floating-point stock drift.
 * Example: 2.5 metres = 2500 millimetres.
 */
export function validateMovement(movement) {
  if (!movement || typeof movement !== "object" || Array.isArray(movement)) {
    throw new TypeError("Movement must be an object");
  }
  const { id, rollId, type, millimetres } = movement;
  if (typeof id !== "string" || !id.trim()) throw new TypeError("id is required");
  if (typeof rollId !== "string" || !rollId.trim()) throw new TypeError("rollId is required");
  if (!["receive", "issue", "adjust-in", "adjust-out"].includes(type)) {
    throw new TypeError("Unsupported movement type");
  }
  if (!Number.isSafeInteger(millimetres) || millimetres <= 0) {
    throw new RangeError("millimetres must be a positive safe integer");
  }
  return movement;
}

/**
 * Apply movements in input order. Reject duplicate event IDs and negative stock.
 * Returns a fresh object mapping roll IDs to available integer millimetres.
 */
export function calculateBalances(movements) {
  if (!Array.isArray(movements)) throw new TypeError("movements must be an array");
  const balances = Object.create(null);
  const seen = new Set();
  for (const movement of movements) {
    validateMovement(movement);
    if (seen.has(movement.id)) throw new Error(`Duplicate movement id: ${movement.id}`);
    seen.add(movement.id);
    const previous = balances[movement.rollId] ?? 0;
    const delta = ["receive", "adjust-in"].includes(movement.type)
      ? movement.millimetres : -movement.millimetres;
    const next = previous + delta;
    if (!Number.isSafeInteger(next)) throw new RangeError("Balance exceeds safe integer range");
    if (next < 0) throw new RangeError(`Insufficient fabric on roll: ${movement.rollId}`);
    balances[movement.rollId] = next;
  }
  return { ...balances };
}

export function millimetresToMetres(millimetres) {
  if (!Number.isSafeInteger(millimetres) || millimetres < 0) {
    throw new RangeError("millimetres must be a non-negative safe integer");
  }
  return millimetres / 1000;
}

export function metresToMillimetres(metres) {
  if (typeof metres !== "number" || !Number.isFinite(metres) || metres < 0) {
    throw new RangeError("metres must be a non-negative finite number");
  }
  const value = metres * 1000;
  if (!Number.isSafeInteger(value)) {
    throw new RangeError("metres must have at most three decimal places and be within safe limits");
  }
  return value;
}
