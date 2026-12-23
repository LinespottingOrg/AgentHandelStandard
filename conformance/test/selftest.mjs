import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { loadSchemas, validateNamed } from "../lib/schema.mjs";
import { runVectors } from "../lib/vectors.mjs";
import { probeShop } from "../lib/probe.mjs";
import { toMarkdown } from "../lib/report.mjs";
import { createValidShop, listen } from "../fixtures/valid-shop.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const registry = loadSchemas();

test("repository discovery example validates", () => {
  const doc = JSON.parse(readFileSync(join(ROOT, "examples", "example-well-known-sacp.json"), "utf8"));
  assert.deepEqual(validateNamed(doc, "discovery.schema.json", null, registry), []);
});

test("versioned vectors match expected valid and invalid results", () => {
  const results = runVectors(join(ROOT, "conformance", "vectors", "1.5.0-draft"), registry);
  assert.ok(results.length >= 15);
  const failed = results.filter((r) => r.status !== "pass");
  assert.deepEqual(failed, []);
});

test("live probe passes against the valid local fixture", async () => {
  const server = createValidShop();
  const url = await listen(server);
  try {
    const checks = await probeShop(url, registry);
    const failed = checks.filter((c) => c.status === "fail");
    assert.deepEqual(failed, []);
    assert.ok(checks.some((c) => c.id === "discovery.document" && c.status === "pass"));
    assert.ok(checks.some((c) => c.id === "catalog.search" && c.status === "pass"));
    assert.ok(checks.some((c) => c.id === "shipping.quote" && c.status === "pass"));
    assert.ok(checks.some((c) => c.id === "handoff.schema" && c.status === "pass"));
    assert.ok(checks.some((c) => c.id === "handoff.local_rails" && c.status === "pass"));
  } finally {
    server.close();
  }
});

test("live probe fails against an invalid discovery fixture", async () => {
  const server = createValidShop({ invalidDiscovery: true });
  const url = await listen(server);
  try {
    const checks = await probeShop(url, registry);
    assert.ok(checks.some((c) => c.id === "discovery.document" && c.status === "fail"));
  } finally {
    server.close();
  }
});

test("unsigned checkout skip is recorded when the fixture requires a signature", async () => {
  const server = createValidShop({ requireSignature: true });
  const url = await listen(server);
  try {
    const checks = await probeShop(url, registry);
    assert.ok(checks.some((c) => c.id === "handoff.signature_required" && c.status === "pass"));
    assert.ok(checks.some((c) => c.id === "handoff.schema" && c.status === "skip"));
  } finally {
    server.close();
  }
});

test("CLI writes JSON and Markdown reports for vectors", async () => {
  const dir = mkdtempSync(join(tmpdir(), "sacp-conf-"));
  const jsonOut = join(dir, "report.json");
  const mdOut = join(dir, "report.md");
  const code = await new Promise((resolve) => {
    const child = spawn(process.execPath, [join(ROOT, "conformance", "cli.mjs"), "--vectors", "--json-out", jsonOut, "--md-out", mdOut], {
      cwd: ROOT,
    });
    child.on("exit", resolve);
  });
  assert.equal(code, 0);
  const report = JSON.parse(readFileSync(jsonOut, "utf8"));
  assert.equal(report.sacp_version, "1.5.0-draft");
  assert.equal(report.pass, true);
  const md = readFileSync(mdOut, "utf8");
  assert.match(md, /SACP conformance report/);
  assert.match(md, /not an ISO standard/);
  assert.match(toMarkdown(report), /pass/);
});
