const { test } = require("node:test");
const assert = require("node:assert/strict");
const os = require("node:os");
const { startServer } = require("./helpers");

test("GET /api/info renvoie le nom de la machine qui répond", async (t) => {
  const server = await startServer({ checkConnection: async () => {} });
  t.after(server.close);

  const response = await fetch(`${server.url}/api/info`);

  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { hostname: os.hostname() });
});