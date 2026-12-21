"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const history = require("./premise-history");

function memoryStorage(initial = null) {
  let value = initial;
  return {
    getItem: () => value,
    setItem: (_key, next) => { value = next; }
  };
}

test("saves separate versions and removes only the selected version", () => {
  const storage = memoryStorage();
  const first = { id: "first", savedAt: "2026-01-01", values: { cnpj: "123", price: "20" } };
  const second = { id: "second", savedAt: "2026-01-02", values: { cnpj: "456", price: "30" } };
  history.save(storage, first);
  history.save(storage, second);
  assert.deepEqual(history.read(storage), [second, first]);
  assert.deepEqual(history.remove(storage, "first"), [second]);
});

test("does not overwrite damaged history or ignore storage failures", () => {
  const storage = memoryStorage("not json");
  assert.throws(() => history.save(storage, { savedAt: "now", values: {} }), /inválido/);
  assert.equal(storage.getItem(), "not json");
  assert.throws(() => history.remove(memoryStorage(), "missing"), /não encontrada/);
  assert.throws(() => history.save({
    getItem: () => null,
    setItem: () => { throw new Error("storage full"); }
  }, { savedAt: "now", values: {} }), /storage full/);
});

test("detects unsaved changes to values and scenario metadata", () => {
  const saved = { kind: "product", selectedScenario: "consumer", values: { price: "50" } };
  assert.equal(history.hasUnsavedChanges({ ...saved, values: { price: "50" } }, saved), false);
  assert.equal(history.hasUnsavedChanges({ ...saved, values: { price: "60" } }, saved), true);
  assert.equal(history.hasUnsavedChanges({ ...saved, selectedScenario: "ecommerce" }, saved), true);
});
