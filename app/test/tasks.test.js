const { test } = require("node:test");
const assert = require("node:assert/strict");
const { startServer } = require("./helpers");

const TASK = { id: 4, title: "Faire les tests", completed: false, created_at: "2026-12-01T10:00:00.000Z" };

function fakeDb(result) {
  const calls = [];
  const db = {
    checkConnection: async () => {},
    pool: {
      query: async (sql, params) => {
        calls.push({ sql, params });
        if (result instanceof Error) throw result;
        return result;
      },
    },
  };
  return { db, calls };
}

async function request(t, db, method, path, body) {
  const server = await startServer(db);
  t.after(server.close);
  const options = { method, headers: { "Content-Type": "application/json" } };
  if (body !== undefined) {
    options.body = typeof body === "string" ? body : JSON.stringify(body);
  }
  return fetch(`${server.url}${path}`, options);
}

test("GET /api/tasks renvoie la liste des tâches", async (t) => {
  const { db } = fakeDb({ rowCount: 1, rows: [TASK] });

  const response = await request(t, db, "GET", "/api/tasks");

  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), [TASK]);
});

test("GET /api/tasks/:id renvoie 404 si la tâche n'existe pas", async (t) => {
  const { db } = fakeDb({ rowCount: 0, rows: [] });

  const response = await request(t, db, "GET", "/api/tasks/99");

  assert.equal(response.status, 404);
});

test("GET /api/tasks/:id renvoie 400 si l'identifiant est invalide", async (t) => {
  const { db, calls } = fakeDb({ rowCount: 0, rows: [] });

  const response = await request(t, db, "GET", "/api/tasks/abc");

  assert.equal(response.status, 400);
  assert.equal(calls.length, 0);
});

test("POST /api/tasks crée une tâche avec un titre nettoyé", async (t) => {
  const { db, calls } = fakeDb({ rowCount: 1, rows: [TASK] });

  const response = await request(t, db, "POST", "/api/tasks", { title: "  Faire les tests  " });

  assert.equal(response.status, 201);
  assert.deepEqual(await response.json(), TASK);
  assert.deepEqual(calls[0].params, ["Faire les tests"]);
});

test("POST /api/tasks refuse un titre vide", async (t) => {
  const { db, calls } = fakeDb({ rowCount: 1, rows: [TASK] });

  const response = await request(t, db, "POST", "/api/tasks", { title: "   " });

  assert.equal(response.status, 400);
  assert.equal(calls.length, 0);
});

test("POST /api/tasks refuse un titre de plus de 255 caractères", async (t) => {
  const { db, calls } = fakeDb({ rowCount: 1, rows: [TASK] });

  const response = await request(t, db, "POST", "/api/tasks", { title: "a".repeat(256) });

  assert.equal(response.status, 400);
  assert.equal(calls.length, 0);
});

test("POST /api/tasks renvoie 400 si le JSON est invalide", async (t) => {
  const { db } = fakeDb({ rowCount: 1, rows: [TASK] });

  const response = await request(t, db, "POST", "/api/tasks", "{pas du json");

  assert.equal(response.status, 400);
  assert.deepEqual(await response.json(), { error: "JSON invalide" });
});

test("PATCH /api/tasks/:id marque une tâche comme terminée", async (t) => {
  const { db, calls } = fakeDb({ rowCount: 1, rows: [{ ...TASK, completed: true }] });

  const response = await request(t, db, "PATCH", "/api/tasks/4", { completed: true });

  assert.equal(response.status, 200);
  assert.equal((await response.json()).completed, true);
  assert.deepEqual(calls[0].params, [null, true, 4]);
});

test("PATCH /api/tasks/:id refuse une valeur de completed invalide", async (t) => {
  const { db, calls } = fakeDb({ rowCount: 1, rows: [TASK] });

  const response = await request(t, db, "PATCH", "/api/tasks/4", { completed: "oui" });

  assert.equal(response.status, 400);
  assert.equal(calls.length, 0);
});

test("PATCH /api/tasks/:id refuse une requête sans modification", async (t) => {
  const { db, calls } = fakeDb({ rowCount: 1, rows: [TASK] });

  const response = await request(t, db, "PATCH", "/api/tasks/4", {});

  assert.equal(response.status, 400);
  assert.equal(calls.length, 0);
});

test("DELETE /api/tasks/:id supprime une tâche", async (t) => {
  const { db } = fakeDb({ rowCount: 1, rows: [] });

  const response = await request(t, db, "DELETE", "/api/tasks/4");

  assert.equal(response.status, 204);
});

test("DELETE /api/tasks/:id renvoie 404 si la tâche n'existe pas", async (t) => {
  const { db } = fakeDb({ rowCount: 0, rows: [] });

  const response = await request(t, db, "DELETE", "/api/tasks/99");

  assert.equal(response.status, 404);
});

test("une erreur de la base renvoie 500 sans détail technique", async (t) => {
  t.mock.method(console, "error", () => {});
  const { db } = fakeDb(new Error("connexion perdue"));

  const response = await request(t, db, "GET", "/api/tasks");

  assert.equal(response.status, 500);
  assert.deepEqual(await response.json(), { error: "Erreur interne du serveur" });
});