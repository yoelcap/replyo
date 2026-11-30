// Minimal stand-in for the Anthropic Messages API, used by the E2E server
// through ANTHROPIC_BASE_URL. CI never reaches api.anthropic.com and never
// spends credits.
//
//   POST /v1/messages        → canned reply that names the model used
//   GET  /__requests         → models requested so far (for assertions)
//   POST /__reset            → clears the request log
//   GET  /health             → 200
import http from "node:http";

const port = Number(process.env.MOCK_ANTHROPIC_PORT ?? 4010);
let requests = [];

const server = http.createServer((req, res) => {
  let body = "";
  req.on("data", (chunk) => (body += chunk));
  req.on("end", () => {
    const send = (status, payload) => {
      res.writeHead(status, { "content-type": "application/json" });
      res.end(JSON.stringify(payload));
    };

    if (req.method === "GET" && req.url === "/health") return send(200, { ok: true });
    if (req.method === "GET" && req.url === "/__requests") return send(200, requests);
    if (req.method === "POST" && req.url === "/__reset") {
      requests = [];
      return send(200, { ok: true });
    }

    if (req.method === "POST" && req.url?.startsWith("/v1/messages")) {
      let parsed = {};
      try {
        parsed = JSON.parse(body);
      } catch {
        return send(400, { type: "error", error: { type: "invalid_request_error", message: "bad json" } });
      }
      const userText = parsed.messages?.[0]?.content ?? "";
      requests.push({ model: parsed.model, at: Date.now(), userText: String(userText).slice(0, 2000) });
      return send(200, {
        id: `msg_mock_${requests.length}`,
        type: "message",
        role: "assistant",
        model: parsed.model,
        content: [
          {
            type: "text",
            text: "Gracias por tomarte el tiempo de escribirnos. Respuesta de prueba generada por el mock de E2E.",
          },
        ],
        stop_reason: "end_turn",
        stop_sequence: null,
        usage: { input_tokens: 321, output_tokens: 42 },
      });
    }

    send(404, { error: "not found" });
  });
});

server.listen(port, "127.0.0.1", () => {
  console.log(`mock-anthropic listening on http://127.0.0.1:${port}`);
});
