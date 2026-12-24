/**
 * Minimal JSON Schema 2020-12 checker for the schemas published in this repository.
 * Zero dependencies. Open draft 1.5.0. Not an ISO standard.
 */
import { readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const SCHEMA_DIR = join(ROOT, "schemas");

export function loadSchemas(dir = SCHEMA_DIR) {
  const byId = new Map();
  const byFile = new Map();
  for (const name of readdirSync(dir)) {
    if (!name.endsWith(".json")) continue;
    const doc = JSON.parse(readFileSync(join(dir, name), "utf8"));
    byFile.set(name, doc);
    if (doc.$id) byId.set(doc.$id, doc);
    byId.set(name, doc);
  }
  return { byId, byFile, dir };
}

function isObject(v) {
  return v !== null && typeof v === "object" && !Array.isArray(v);
}

function typeOf(v) {
  if (v === null) return "null";
  if (Array.isArray(v)) return "array";
  if (typeof v === "number") return Number.isInteger(v) ? "integer" : "number";
  return typeof v;
}

function matchesType(v, t) {
  if (t === "number") return typeof v === "number";
  if (t === "integer") return typeof v === "number" && Number.isInteger(v);
  return typeOf(v) === t || (t === "object" && isObject(v));
}

function resolveRef(ref, current, registry) {
  if (ref.startsWith("#")) {
    return { schema: pointer(current, ref.slice(1)), root: current };
  }
  const [id, frag] = ref.split("#");
  let root = registry.byId.get(id);
  if (!root && id.endsWith(".json")) {
    const file = id.split("/").pop();
    root = registry.byFile.get(file);
  }
  if (!root) throw new Error("unresolved $ref " + ref);
  return { schema: frag ? pointer(root, frag) : root, root };
}

function pointer(doc, frag) {
  if (!frag || frag === "/") return doc;
  const parts = frag.replace(/^\//, "").split("/").map((p) => p.replace(/~1/g, "/").replace(/~0/g, "~"));
  let cur = doc;
  for (const p of parts) {
    if (cur == null || !(p in cur)) throw new Error("bad JSON pointer " + frag);
    cur = cur[p];
  }
  return cur;
}

function checkFormat(value, format) {
  if (typeof value !== "string") return true;
  if (format === "date-time") return /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z$/.test(value);
  if (format === "date") return /^\d{4}-\d{2}-\d{2}$/.test(value);
  if (format === "uri") {
    try {
      const u = new URL(value);
      return u.protocol === "https:" || u.protocol === "http:";
    } catch {
      return false;
    }
  }
  return true;
}

export function validate(instance, schema, registry, currentRoot = schema, path = "$") {
  const errors = [];
  walk(instance, schema, registry, currentRoot, path, errors);
  return errors;
}

function walk(instance, schema, registry, currentRoot, path, errors) {
  if (schema === true || schema == null) return;
  if (schema === false) {
    errors.push(path + ": schema is false");
    return;
  }
  if (schema.$ref) {
    const resolved = resolveRef(schema.$ref, currentRoot, registry);
    walk(instance, resolved.schema, registry, resolved.root, path, errors);
  }
  if (schema.allOf) {
    for (const sub of schema.allOf) walk(instance, sub, registry, currentRoot, path, errors);
  }
  if (schema.anyOf) {
    const ok = schema.anyOf.some((sub) => validate(instance, sub, registry, currentRoot, path).length === 0);
    if (!ok) errors.push(path + ": anyOf failed");
  }
  if (schema.oneOf) {
    const n = schema.oneOf.filter((sub) => validate(instance, sub, registry, currentRoot, path).length === 0).length;
    if (n !== 1) errors.push(path + ": oneOf matched " + n);
  }
  if (schema.if) {
    const pass = validate(instance, schema.if, registry, currentRoot, path).length === 0;
    if (pass && schema.then) walk(instance, schema.then, registry, currentRoot, path, errors);
    if (!pass && schema.else) walk(instance, schema.else, registry, currentRoot, path, errors);
  }
  if (schema.const !== undefined && JSON.stringify(instance) !== JSON.stringify(schema.const)) {
    errors.push(path + ": const mismatch");
  }
  if (schema.enum && !schema.enum.some((v) => JSON.stringify(v) === JSON.stringify(instance))) {
    errors.push(path + ": not in enum");
  }
  if (schema.type) {
    const types = Array.isArray(schema.type) ? schema.type : [schema.type];
    if (!types.some((t) => matchesType(instance, t))) {
      errors.push(path + ": expected type " + types.join("|") + ", got " + typeOf(instance));
      return;
    }
  }
  if (typeof instance === "string") {
    if (schema.minLength != null && instance.length < schema.minLength) errors.push(path + ": minLength");
    if (schema.maxLength != null && instance.length > schema.maxLength) errors.push(path + ": maxLength");
    if (schema.pattern && !new RegExp(schema.pattern).test(instance)) errors.push(path + ": pattern " + schema.pattern);
    if (schema.format && !checkFormat(instance, schema.format)) errors.push(path + ": format " + schema.format);
  }
  if (typeof instance === "number") {
    if (schema.minimum != null && instance < schema.minimum) errors.push(path + ": minimum");
    if (schema.maximum != null && instance > schema.maximum) errors.push(path + ": maximum");
  }
  if (Array.isArray(instance)) {
    if (schema.minItems != null && instance.length < schema.minItems) errors.push(path + ": minItems");
    if (schema.maxItems != null && instance.length > schema.maxItems) errors.push(path + ": maxItems");
    if (schema.uniqueItems) {
      const seen = new Set(instance.map((x) => JSON.stringify(x)));
      if (seen.size !== instance.length) errors.push(path + ": uniqueItems");
    }
    if (schema.items) instance.forEach((item, i) => walk(item, schema.items, registry, currentRoot, path + "[" + i + "]", errors));
  }
  if (isObject(instance)) {
    for (const key of schema.required || []) {
      if (!(key in instance)) errors.push(path + ": missing " + key);
    }
    const props = schema.properties || {};
    for (const [key, sub] of Object.entries(props)) {
      if (key in instance) walk(instance[key], sub, registry, currentRoot, path + "." + key, errors);
    }
    if (schema.additionalProperties === false) {
      for (const key of Object.keys(instance)) {
        if (!(key in props)) errors.push(path + ": unexpected " + key);
      }
    } else if (isObject(schema.additionalProperties)) {
      for (const key of Object.keys(instance)) {
        if (!(key in props)) walk(instance[key], schema.additionalProperties, registry, currentRoot, path + "." + key, errors);
      }
    }
  }
}

export function validateNamed(instance, schemaFile, fragment, registry) {
  const root = registry.byFile.get(schemaFile);
  if (!root) throw new Error("missing schema " + schemaFile);
  const schema = fragment ? pointer(root, fragment.replace(/^#/, "")) : root;
  return validate(instance, schema, registry, root);
}
