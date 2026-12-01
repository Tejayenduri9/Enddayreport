// Run with: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { fromFields, toFields } from "./firestoreValues.js";

test("round-trips strings, numbers, booleans, arrays and maps", () => {
  const obj = { name: "Ana", n: 3, x: 2.5, ok: true, keys: ["spice", "karavalli"], nested: { a: "1" }, none: null };
  assert.deepEqual(fromFields(toFields(obj)), obj);
});

test("dates become timestamps and come back as ISO strings", () => {
  const when = new Date("2026-11-30T10:00:00.000Z");
  const fields = toFields({ createdAt: when });
  assert.deepEqual(fields.createdAt, { timestampValue: when.toISOString() });
  assert.equal(fromFields(fields).createdAt, when.toISOString());
});

test("undefined fields are dropped", () => {
  assert.deepEqual(Object.keys(toFields({ a: 1, b: undefined })), ["a"]);
});

test("integerValue strings decode to numbers", () => {
  assert.equal(fromFields({ n: { integerValue: "42" } }).n, 42);
});
