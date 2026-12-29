/**
 * Moderated SACP notes. Public reads return approved rows only.
 * Run: node tools/test_reviews.mjs
 */
import assert from "node:assert/strict";
import worker from "../worker.js";
import { REVIEW_THANKS, handleReviews } from "../site-reviews.mjs";

const JPEG = btoa(String.fromCharCode(0xff, 0xd8, 0xff, 0xe0, ...new Array(40).fill(0)));
const COMMENT = "We wired catalog search and a signed checkout handoff on a test shop. The note should stay hidden until someone approves it.";

class ReviewsDb {
  constructor() {
    this.rows = [];
  }

  prepare(sql) {
    const rows = this.rows;
    const exec = (args) => ({
      async run() {
        if (sql.includes("CREATE")) return { success: true };
        if (sql.startsWith("INSERT")) {
          rows.push({
            id: args[0],
            created_at: args[1],
            status: "pending",
            rating: args[2],
            display_name: args[3],
            organisation: args[4],
            role: args[5],
            comment: args[6],
            email: args[7],
            photo_jpeg: args[8],
            ip_hash: args[9],
            consent: 1,
          });
          return { success: true };
        }
        if (sql.startsWith("UPDATE")) {
          const row = rows.find((item) => item.id === args[1]);
          if (!row) return { success: true, meta: { changes: 0 } };
          row.status = args[0];
          return { success: true, meta: { changes: 1 } };
        }
        throw new Error("unexpected run " + sql);
      },
      async first() {
        if (sql.includes("COUNT")) {
          const n = rows.filter((item) => item.ip_hash === args[0] && item.created_at >= args[1]).length;
          return { n };
        }
        if (sql.includes("photo_jpeg")) {
          const row = rows.find((item) => item.id === args[0] && item.status === "approved");
          return row ? { photo_jpeg: row.photo_jpeg } : null;
        }
        if (sql.includes("WHERE id")) return rows.find((item) => item.id === args[0]) || null;
        throw new Error("unexpected first " + sql);
      },
      async all() {
        const shape = (item) => ({
          ...item,
          has_photo: item.photo_jpeg ? 1 : 0,
        });
        if (sql.includes("email")) return { results: rows.map(shape) };
        if (sql.includes("status = 'approved'")) {
          return {
            results: rows.filter((item) => item.status === "approved").map(shape),
          };
        }
        throw new Error("unexpected all " + sql);
      },
    });
    const bound = exec([]);
    bound.bind = (...args) => exec(args);
    return bound;
  }
}

function envWith(db) {
  return {
    ADMIN_TOKEN: "test-token-not-a-secret",
    REVIEWS: db,
    CERTIFICATES: { prepare() { throw new Error("certificates touched"); } },
    PLUGINS: { put() { throw new Error("plugins touched"); } },
    ASSETS: { fetch: async () => new Response("page", { status: 200 }) },
  };
}

function note(extra = {}) {
  return {
    rating: 5,
    display_name: "Ada Shop",
    organisation: "Example Shop",
    role: "implementer",
    comment: COMMENT,
    email: "ada@example.com",
    consent: true,
    company_url: "",
    ...extra,
  };
}

async function post(env, body, ip = "203.0.113.9") {
  return worker.fetch(new Request("https://standardagentcommerceprotocol.org/api/reviews", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      origin: "https://standardagentcommerceprotocol.org",
      "cf-connecting-ip": ip,
    },
    body: JSON.stringify(body),
  }), env);
}

let passed = 0;
async function check(name, fn) {
  await fn();
  passed += 1;
  console.log("ok  ", name);
}

const db = new ReviewsDb();
const env = envWith(db);

await check("missing binding does not touch certificates", async () => {
  const response = await worker.fetch(new Request("https://standardagentcommerceprotocol.org/api/reviews"), {
    CERTIFICATES: env.CERTIFICATES,
    PLUGINS: env.PLUGINS,
    ASSETS: env.ASSETS,
  });
  assert.equal(response.status, 503);
  assert.equal((await response.json()).error, "storage_unavailable");
});

await check("empty public list", async () => {
  const response = await worker.fetch(new Request("https://standardagentcommerceprotocol.org/api/reviews"), env);
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.deepEqual(body, { brand: "sacp", reviews: [], count: 0, average_rating: null });
});

await check("pending note stays hidden and drops the email", async () => {
  const response = await post(env, note({ status: "approved", photo_jpeg: JPEG }));
  assert.equal(response.status, 202);
  assert.equal((await response.json()).message, REVIEW_THANKS);
  const pub = await (await worker.fetch(new Request("https://standardagentcommerceprotocol.org/api/reviews"), env)).json();
  assert.equal(pub.count, 0);
  assert.equal(JSON.stringify(pub).includes("ada@example.com"), false);
  assert.equal(db.rows.length, 1);
  assert.equal(db.rows[0].status, "pending");
  assert.equal(db.rows[0].photo_jpeg, JPEG);
});

await check("honeypot is not stored", async () => {
  const response = await post(env, note({ company_url: "https://spam.example" }), "203.0.113.10");
  assert.equal(response.status, 202);
  assert.equal(db.rows.length, 1);
});

await check("consent and rating are required", async () => {
  assert.equal((await post(env, note({ consent: false }), "203.0.113.11")).status, 400);
  assert.equal((await post(env, note({ rating: 0 }), "203.0.113.12")).status, 400);
  assert.equal((await post(env, note({ photo_jpeg: btoa("not a jpeg") }), "203.0.113.13")).status, 400);
  assert.equal(db.rows.length, 1);
});

await check("admin approve publishes the note without the email", async () => {
  const denied = await worker.fetch(new Request("https://standardagentcommerceprotocol.org/api/admin/reviews"), env);
  assert.equal(denied.status, 401);
  const listed = await worker.fetch(new Request("https://standardagentcommerceprotocol.org/api/admin/reviews", {
    headers: { authorization: "Bearer test-token-not-a-secret" },
  }), env);
  const admin = await listed.json();
  assert.equal(admin.reviews.length, 1);
  assert.equal(admin.reviews[0].email, "ada@example.com");
  const id = admin.reviews[0].id;
  const approved = await worker.fetch(new Request("https://standardagentcommerceprotocol.org/api/admin/reviews/" + id, {
    method: "POST",
    headers: {
      authorization: "Bearer test-token-not-a-secret",
      "content-type": "application/json",
    },
    body: JSON.stringify({ status: "approved" }),
  }), env);
  assert.equal(approved.status, 200);
  const pub = await (await worker.fetch(new Request("https://standardagentcommerceprotocol.org/api/reviews"), env)).json();
  assert.equal(pub.count, 1);
  assert.equal(pub.reviews[0].id, id);
  assert.equal(pub.reviews[0].photo, "/api/reviews/" + id + "/photo");
  assert.equal(Object.hasOwn(pub.reviews[0], "email"), false);
  const photo = await worker.fetch(new Request("https://standardagentcommerceprotocol.org" + pub.reviews[0].photo), env);
  assert.equal(photo.status, 200);
  assert.equal(photo.headers.get("content-type"), "image/jpeg");
  const bytes = new Uint8Array(await photo.arrayBuffer());
  assert.equal(bytes[0], 0xff);
  assert.equal(bytes[1], 0xd8);
});

await check("reject hides the note and the photo", async () => {
  const id = db.rows[0].id;
  const rejected = await worker.fetch(new Request("https://standardagentcommerceprotocol.org/api/admin/reviews/" + id, {
    method: "POST",
    headers: {
      authorization: "Bearer test-token-not-a-secret",
      "content-type": "application/json",
    },
    body: JSON.stringify({ status: "rejected" }),
  }), env);
  assert.equal(rejected.status, 200);
  const pub = await (await worker.fetch(new Request("https://standardagentcommerceprotocol.org/api/reviews"), env)).json();
  assert.equal(pub.count, 0);
  const photo = await worker.fetch(new Request("https://standardagentcommerceprotocol.org/api/reviews/" + id + "/photo"), env);
  assert.equal(photo.status, 404);
});

await check("three notes a day then rate limit", async () => {
  for (let i = 0; i < 3; i++) {
    const response = await post(env, note({ display_name: "Shop " + i }), "203.0.113.50");
    assert.equal(response.status, 202);
  }
  const blocked = await post(env, note({ display_name: "Shop 4" }), "203.0.113.50");
  assert.equal(blocked.status, 429);
});

await check("alias POST is not redirected", async () => {
  const response = await worker.fetch(new Request("https://agentictradestandard.org/api/reviews", {
    method: "POST",
    headers: { "content-type": "application/json", "cf-connecting-ip": "203.0.113.70" },
    body: JSON.stringify(note()),
  }), env);
  assert.notEqual(response.status, 301);
  assert.equal(response.headers.get("location"), null);
  assert.equal(response.status, 202);
});

await check("other paths are not claimed", async () => {
  const response = await handleReviews(
    new Request("https://standardagentcommerceprotocol.org/api/plugins/license"),
    env,
    new URL("https://standardagentcommerceprotocol.org/api/plugins/license"),
  );
  assert.equal(response, null);
});

console.log("reviews passed: " + passed);
if (passed !== 10) {
  console.error("expected 10 checks, got " + passed);
  process.exit(1);
}
