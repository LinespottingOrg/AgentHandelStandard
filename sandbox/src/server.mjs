import http from "node:http";
import { createState, handleRequest } from "./app.mjs";

const port = Number(process.env.PORT || 8788);
const state = createState();
const env = {
  SACP_SANDBOX_ADMIN_KEY: process.env.SACP_SANDBOX_ADMIN_KEY || "",
  SACP_SANDBOX_LICENSE_SECRET: process.env.SACP_SANDBOX_LICENSE_SECRET || "",
  SANDBOX_SIGNING_JWK: process.env.SANDBOX_SIGNING_JWK || "",
};

const server = http.createServer(async (req, res) => {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  const body = Buffer.concat(chunks);
  const url = "http://" + (req.headers.host || "127.0.0.1:" + port) + req.url;
  const headers = new Headers();
  for (const [k, v] of Object.entries(req.headers)) {
    if (v) headers.set(k, Array.isArray(v) ? v.join(",") : v);
  }
  const request = new Request(url, { method: req.method, headers, body: req.method === "GET" || req.method === "HEAD" ? undefined : body });
  const response = await handleRequest(request, env, state);
  res.writeHead(response.status, Object.fromEntries(response.headers.entries()));
  res.end(Buffer.from(await response.arrayBuffer()));
});

server.listen(port, "127.0.0.1", () => {
  console.log("SACP sandbox listening on http://127.0.0.1:" + port);
});
