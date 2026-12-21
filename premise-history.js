"use strict";

(function initializePremiseHistory(global) {
  const storageKey = "calculadora-reforma-tributaria.premissas.v1";

  function read(storage) {
    const raw = storage.getItem(storageKey);
    if (raw === null) return [];
    let versions;
    try {
      versions = JSON.parse(raw);
    } catch {
      throw new Error("O histórico salvo está inválido; não foi alterado.");
    }
    if (!Array.isArray(versions) || versions.some((version) =>
      !version || typeof version !== "object" || typeof version.id !== "string" || typeof version.savedAt !== "string" ||
      !version.values || typeof version.values !== "object" || Array.isArray(version.values)
    )) {
      throw new Error("O histórico salvo está inválido; não foi alterado.");
    }
    return versions;
  }

  function save(storage, version) {
    const versions = read(storage);
    versions.unshift(version);
    storage.setItem(storageKey, JSON.stringify(versions));
    return versions;
  }

  function remove(storage, id) {
    const versions = read(storage);
    const index = versions.findIndex((version) => version.id === id);
    if (index < 0) {
      throw new Error("Versão não encontrada; atualize o histórico.");
    }
    versions.splice(index, 1);
    storage.setItem(storageKey, JSON.stringify(versions));
    return versions;
  }

  function hasUnsavedChanges(current, saved) {
    return JSON.stringify(current) !== JSON.stringify(saved);
  }

  const api = { read, save, remove, hasUnsavedChanges };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  global.PremiseHistory = api;
})(typeof globalThis !== "undefined" ? globalThis : window);
