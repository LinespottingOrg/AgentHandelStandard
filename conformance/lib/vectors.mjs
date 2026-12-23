/** Load and evaluate versioned JSON test vectors. */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { validateNamed } from "./schema.mjs";

export function loadVectors(dir) {
  const files = readdirSync(dir).filter((n) => n.endsWith(".json") && n !== "index.json").sort();
  return files.map((name) => {
    const doc = JSON.parse(readFileSync(join(dir, name), "utf8"));
    doc._file = name;
    return doc;
  });
}

export function evaluateVector(vector, registry) {
  const errors = validateNamed(vector.document, vector.schema, vector.fragment || null, registry);
  const valid = errors.length === 0;
  const expectValid = vector.expect === "valid";
  const pass = valid === expectValid;
  return {
    id: vector.id,
    layer: vector.layer,
    level: vector.level || 1,
    status: pass ? "pass" : "fail",
    detail: pass
      ? vector.expect + " as expected"
      : "expected " + vector.expect + (errors[0] ? "; first error: " + errors[0] : "; document unexpectedly validated"),
    errors,
  };
}

export function runVectors(dir, registry) {
  return loadVectors(dir).map((v) => evaluateVector(v, registry));
}
