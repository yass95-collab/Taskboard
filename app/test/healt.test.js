const { test } = require("node:test");
const assert = require("node:assert/strict");
const { startServer } = require("./helpers");

test("GET /healthz renvoie 200 sans interroger la base", async (t) => {
  let called = false;
  const db = { checkConnection: async () => { called = true; } };
  const server = await startServer(db);
  t.after(server.close);

  const response = await fetch(`${server.url}/healthz`);

  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { status: "ok" });
  assert.equal(called, false);
});

test("GET /readyz renvoie 200 quand la base répond", async (t) => {
  const db = { checkConnection: async () => {} };
  const server = await startServer(db);
  t.after(server.close);

  const response = await fetch(`${server.url}/readyz`);

  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { status: "ready" });
});

test("GET /readyz renvoie 503 quand la base ne répond pas", async (t) => {
  const db = { checkConnection: async () => { throw new Error("base coupée"); } };
  const server = await startServer(db);
  t.after(server.close);

  const response = await fetch(`${server.url}/readyz`);

  assert.equal(response.status, 503);
  assert.deepEqual(await response.json(), { status: "unavailable" });
});