/** RFC 8785 JSON Canonicalization Scheme for terms_hash. */
export function canonicalize(value) {
    return serialize(value);
}
function serialize(value) {
    if (value === null)
        return "null";
    if (typeof value === "boolean")
        return value ? "true" : "false";
    if (typeof value === "number") {
        if (!Number.isFinite(value)) {
            throw new Error("JCS cannot canonicalize a non-finite number");
        }
        return JSON.stringify(value);
    }
    if (typeof value === "string")
        return JSON.stringify(value);
    if (Array.isArray(value)) {
        return "[" + value.map((item) => serialize(item)).join(",") + "]";
    }
    if (typeof value === "object") {
        const obj = value;
        const keys = Object.keys(obj).sort();
        const parts = [];
        for (const key of keys) {
            const item = obj[key];
            if (item === undefined)
                continue;
            parts.push(JSON.stringify(key) + ":" + serialize(item));
        }
        return "{" + parts.join(",") + "}";
    }
    throw new Error("JCS cannot canonicalize this value");
}
//# sourceMappingURL=canonical.js.map