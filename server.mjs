import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { classify } from "./mock-ai.mjs";

const html = await readFile(new URL("./index.html", import.meta.url));
const ALLOWED_TOPICS = new Set(["delivery", "pricing", "other"]);
const MODEL_TIMEOUT_MS = 300;

function json(response, status, body) {
  response.writeHead(status, { "Content-Type": "application/json; charset=utf-8" });
  response.end(JSON.stringify(body));
}

async function readJsonBody(request) {
  const chunks = [];
  for await (const chunk of request) chunks.push(chunk);
  return JSON.parse(Buffer.concat(chunks).toString("utf8"));
}

function isValidDraft(draft) {
  return typeof draft === "string" && draft.trim().length > 0;
}

function isValidModelResult(result) {
  return (
    result &&
    typeof result === "object" &&
    ALLOWED_TOPICS.has(result.topic) &&
    isValidDraft(result.draft)
  );
}

async function handleTriage(request, response) {
  let body;
  try {
    body = await readJsonBody(request);
  } catch {
    return json(response, 400, { status: "invalid_input" });
  }

  const { text } = body ?? {};
  if (typeof text !== "string" || text.trim().length === 0) {
    return json(response, 400, { status: "invalid_input" });
  }

  try {
    const raw = await classify(text, { signal: AbortSignal.timeout(MODEL_TIMEOUT_MS) });
    let result;
    try {
      result = JSON.parse(raw);
    } catch {
      return json(response, 200, { status: "manual_review", topic: null, draft: null });
    }

    if (!isValidModelResult(result)) {
      return json(response, 200, { status: "manual_review", topic: null, draft: null });
    }

    return json(response, 200, {
      status: "ready",
      topic: result.topic,
      draft: result.draft,
    });
  } catch {
    return json(response, 200, { status: "manual_review", topic: null, draft: null });
  }
}

export function startServer(port = Number(process.env.PORT || 3000), host = "127.0.0.1") {
  const server = createServer(async (request, response) => {
    if (request.method === "GET" && request.url === "/") {
      response.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
      response.end(html);
      return;
    }
    if (request.method !== "POST" || request.url !== "/api/triage") {
      return json(response, 404, { status: "not_found" });
    }
    await handleTriage(request, response);
  });

  return new Promise((resolve) => {
    server.listen(port, host, () => resolve(server));
  });
}

const isDirectRun =
  Boolean(process.argv[1]) && import.meta.url === pathToFileURL(process.argv[1]).href;

if (isDirectRun) {
  await startServer();
}
