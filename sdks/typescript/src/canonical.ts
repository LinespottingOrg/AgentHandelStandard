/** RFC 8785 JSON Canonicalization Scheme for terms_hash. */

export function canonicalize(value: unknown): string {
  return serialize(value);
}

function serialize(value: unknown): string {
  if (value === null) return "null";
  if (typeof value === "boolean") return value ? "true" : "false";
  if (typeof value === "number") {
    if (!Number.isFinite(value)) {
      throw new Error("JCS cannot canonicalize a non-finite number");
    }
    return JSON.stringify(value);
  }
  if (typeof value === "string") return JSON.stringify(value);
  if (Array.isArray(value)) {
    return "[" + value.map((item) => serialize(item)).join(",") + "]";
  }
  if (typeof value === "object") {
    const obj = value as Record<string, unknown>;
    const keys = Object.keys(obj).sort();
    const parts: string[] = [];
    for (const key of keys) {
      const item = obj[key];
      if (item === undefined) continue;
      parts.push(JSON.stringify(key) + ":" + serialize(item));
    }
    return "{" + parts.join(",") + "}";
  }
  throw new Error("JCS cannot canonicalize this value");
}
