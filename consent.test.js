"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

test("consent script stores choices and contains no automatic AdSense loader", () => {
  const text = fs.readFileSync(path.join(__dirname, "consent.js"), "utf8");
  assert.match(text, /calculadora-nova-reforma\.cookie-consent\.v1/);
  assert.match(text, /setConsent/);
  assert.match(text, /value === "accepted"/);
  assert.match(text, /loadAds/);
  assert.doesNotMatch(text, /<script[^>]+pagead2/);
});

test("privacy page discloses local storage, optional CNPJ, external services and advertising", () => {
  const text = fs.readFileSync(path.join(__dirname, "privacidade.html"), "utf8");
  assert.match(text, /BrasilAPI/);
  assert.match(text, /Google AdSense/);
  assert.match(text, /localStorage/);
  assert.match(text, /cookies/);
  assert.match(text, /LGPD/);
  assert.match(text, /pub-6675017048254567/);
});
