import { test } from "node:test";
import assert from "node:assert/strict";
import { startServer } from "../server.mjs";

async function withServer(run) {
  const server = await startServer(0);
  const { port } = server.address();
  try {
    await run(`http://127.0.0.1:${port}`);
  } finally {
    await new Promise((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()));
    });
  }
}

async function triage(baseUrl, body) {
  const response = await fetch(`${baseUrl}/api/triage`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  return { status: response.status, body: await response.json() };
}

test("model failure returns manual_review", async () => {
  await withServer(async (baseUrl) => {
    const { status, body } = await triage(baseUrl, { text: "Нужна помощь [error]" });
    assert.equal(status, 200);
    assert.deepEqual(body, {
      status: "manual_review",
      topic: null,
      draft: null,
    });
  });
});

test("model timeout returns manual_review", async () => {
  await withServer(async (baseUrl) => {
    const { status, body } = await triage(baseUrl, { text: "Проверка [timeout]" });
    assert.equal(status, 200);
    assert.deepEqual(body, {
      status: "manual_review",
      topic: null,
      draft: null,
    });
  });
});

test("empty text returns invalid_input", async () => {
  await withServer(async (baseUrl) => {
    const { status, body } = await triage(baseUrl, { text: "   " });
    assert.equal(status, 400);
    assert.deepEqual(body, { status: "invalid_input" });
  });
});

test("valid request returns ready topic and draft", async () => {
  await withServer(async (baseUrl) => {
    const { status, body } = await triage(baseUrl, {
      text: "Когда будет доставка заказа?",
    });
    assert.equal(status, 200);
    assert.equal(body.status, "ready");
    assert.equal(body.topic, "delivery");
    assert.equal(typeof body.draft, "string");
    assert.ok(body.draft.trim().length > 0);
  });
});
