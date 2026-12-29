/**
 * Moderated notes for the SACP site.
 *
 * Public GET returns approved notes only. POST stores a pending note.
 * Nothing is published until an admin sets status to approved.
 * Photos stay in the REVIEWS D1 database. Never write them to PLUGINS
 * and never write a note into CERTIFICATES.
 *
 * REVIEWS is a separate D1 binding. It is not created in wrangler.jsonc.
 * When the binding is missing, these routes answer storage_unavailable
 * and do not touch any other binding.
 */

export const REVIEW_THANKS =
  "Thank you. This note is not public yet. It is reviewed before it is shown.";

const ID_RE = /^rv_[0-9a-f]{16}$/;
const ROLES = new Set(["", "shop", "agent", "implementer", "other"]);
const MAX_BODY = 250000;
const MAX_PHOTO_CHARS = 220000;
const MAX_PHOTO_BYTES = 160 * 1024;

function json(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
      "x-content-type-options": "nosniff",
    },
  });
}

function authorised(request, env) {
  const token = String((env && env.ADMIN_TOKEN) || "");
  if (!token) return false;
  const header = request.headers.get("authorization") || "";
  const expected = "Bearer " + token;
  if (header.length !== expected.length) return false;
  let diff = 0;
  for (let i = 0; i < header.length; i++) diff |= header.charCodeAt(i) ^ expected.charCodeAt(i);
  return diff === 0;
}

function originAllowed(request, url) {
  const origin = request.headers.get("origin");
  if (!origin) return true;
  try {
    return new URL(origin).host === url.host;
  } catch {
    return false;
  }
}

function cleanLine(value, min, max) {
  const text = String(value ?? "").replace(/[\u0000-\u001F\u007F]/g, "").trim();
  if (text.length < min || text.length > max) return null;
  return text;
}

function newId() {
  const bytes = new Uint8Array(8);
  crypto.getRandomValues(bytes);
  return "rv_" + [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
}

async function ipHash(request) {
  const ip = request.headers.get("cf-connecting-ip") || request.headers.get("x-forwarded-for") || "unknown";
  const first = ip.split(",")[0].trim();
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode("sacp-review-ip-v1|" + first));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("").slice(0, 32);
}

function photoBytes(value) {
  if (value == null || value === "") return { jpeg: null };
  const clean = String(value).replace(/\s/g, "");
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(clean) || clean.length > MAX_PHOTO_CHARS) return { error: "photo" };
  let bin;
  try {
    bin = atob(clean);
  } catch {
    return { error: "photo" };
  }
  if (bin.length < 32 || bin.length > MAX_PHOTO_BYTES) return { error: "photo" };
  const b0 = bin.charCodeAt(0);
  const b1 = bin.charCodeAt(1);
  const b2 = bin.charCodeAt(2);
  if (b0 !== 0xff || b1 !== 0xd8 || b2 !== 0xff) return { error: "photo" };
  return { jpeg: clean };
}

function publicReview(row) {
  return {
    id: row.id,
    rating: row.rating,
    display_name: row.display_name,
    organisation: row.organisation || "",
    role: row.role || "",
    comment: row.comment,
    created_at: String(row.created_at).slice(0, 10),
    photo: row.has_photo ? "/api/reviews/" + row.id + "/photo" : null,
  };
}

function adminReview(row) {
  return {
    id: row.id,
    created_at: row.created_at,
    status: row.status,
    rating: row.rating,
    display_name: row.display_name,
    organisation: row.organisation || "",
    role: row.role || "",
    comment: row.comment,
    email: row.email || "",
    has_photo: row.has_photo ? true : false,
  };
}

async function ensure(db) {
  await db.prepare(`CREATE TABLE IF NOT EXISTS reviews (
    id TEXT PRIMARY KEY,
    created_at TEXT NOT NULL,
    status TEXT NOT NULL,
    rating INTEGER NOT NULL,
    display_name TEXT NOT NULL,
    organisation TEXT NOT NULL DEFAULT '',
    role TEXT NOT NULL DEFAULT '',
    comment TEXT NOT NULL,
    email TEXT NOT NULL DEFAULT '',
    photo_jpeg TEXT,
    ip_hash TEXT NOT NULL,
    consent INTEGER NOT NULL
  )`).run();
  await db.prepare("CREATE INDEX IF NOT EXISTS reviews_status_created ON reviews (status, created_at)").run();
}

async function listApproved(db) {
  const out = await db.prepare(
    `SELECT id, rating, display_name, organisation, role, comment, created_at,
            CASE WHEN photo_jpeg IS NOT NULL AND length(photo_jpeg) > 0 THEN 1 ELSE 0 END AS has_photo
     FROM reviews WHERE status = 'approved' ORDER BY created_at DESC LIMIT 50`,
  ).bind().all();
  const reviews = (out.results || []).map(publicReview);
  const count = reviews.length;
  let average = null;
  if (count) {
    const sum = reviews.reduce((n, row) => n + Number(row.rating), 0);
    average = Math.round((sum / count) * 10) / 10;
  }
  return { brand: "sacp", reviews, count, average_rating: average };
}

function thanks() {
  return json({ ok: true, status: "pending_review", message: REVIEW_THANKS }, 202);
}

async function postReview(request, env, url) {
  if (!originAllowed(request, url)) return json({ error: "bad_origin" }, 403);
  const raw = await request.text();
  if (raw.length > MAX_BODY) return json({ error: "too_large" }, 413);
  let body;
  try {
    body = JSON.parse(raw);
  } catch {
    return json({ error: "invalid_json" }, 400);
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) return json({ error: "invalid_json" }, 400);

  const db = env.REVIEWS;
  const hash = await ipHash(request);
  const since = new Date(Date.now() - 86400000).toISOString();
  const recent = await db.prepare(
    "SELECT COUNT(*) AS n FROM reviews WHERE ip_hash = ? AND created_at >= ?",
  ).bind(hash, since).first();
  if (recent && Number(recent.n) >= 3) return json({ error: "rate_limited" }, 429);

  const honeypot = String(body.company_url || body.website || "").trim();
  if (honeypot) return thanks();

  const rating = body.rating;
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) return json({ error: "invalid_rating" }, 400);
  const displayName = cleanLine(body.display_name, 2, 60);
  const comment = cleanLine(body.comment, 40, 1500);
  const organisation = cleanLine(body.organisation || "", 0, 80);
  const role = String(body.role || "");
  const emailRaw = cleanLine(body.email || "", 0, 120);
  if (!displayName || !comment || organisation == null || emailRaw == null) return json({ error: "invalid_note" }, 400);
  if (!ROLES.has(role)) return json({ error: "invalid_note" }, 400);
  if (emailRaw && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailRaw)) return json({ error: "invalid_note" }, 400);
  if ((comment.match(/https?:/gi) || []).length > 2) return json({ error: "invalid_note" }, 400);
  if (body.consent !== true) return json({ error: "consent_required" }, 400);
  const photo = photoBytes(body.photo_jpeg);
  if (photo.error) return json({ error: "invalid_photo" }, 400);

  const id = newId();
  const created = new Date().toISOString();
  await db.prepare(
    `INSERT INTO reviews (
      id, created_at, status, rating, display_name, organisation, role, comment, email, photo_jpeg, ip_hash, consent
    ) VALUES (?, ?, 'pending', ?, ?, ?, ?, ?, ?, ?, ?, 1)`,
  ).bind(id, created, rating, displayName, organisation, role, comment, emailRaw, photo.jpeg, hash).run();
  return thanks();
}

async function photoResponse(db, id) {
  const row = await db.prepare(
    "SELECT photo_jpeg FROM reviews WHERE id = ? AND status = 'approved'",
  ).bind(id).first();
  if (!row || !row.photo_jpeg) return json({ error: "not_found" }, 404);
  const bytes = Uint8Array.from(atob(row.photo_jpeg), (ch) => ch.charCodeAt(0));
  return new Response(bytes, {
    status: 200,
    headers: {
      "content-type": "image/jpeg",
      "cache-control": "public, max-age=300",
      "x-content-type-options": "nosniff",
    },
  });
}

/**
 * @returns {Promise<Response|null>} null when the path is not a review route
 */
export async function handleReviews(request, env, url) {
  const path = url.pathname.replace(/\/+$/, "") || "/";
  const photoId = path.match(/^\/api\/reviews\/(rv_[0-9a-f]{16})\/photo$/);
  const adminId = path.match(/^\/api\/admin\/reviews\/(rv_[0-9a-f]{16})$/);
  const isPublic = path === "/api/reviews" || photoId;
  const isAdmin = path === "/api/admin/reviews" || adminId;
  if (!isPublic && !isAdmin) return null;

  if (request.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: { allow: "GET, POST, HEAD, OPTIONS" } });
  }
  if (isAdmin && !authorised(request, env)) return json({ error: "unauthorised" }, 401);
  if (!env || !env.REVIEWS) return json({ error: "storage_unavailable" }, 503);

  try {
    await ensure(env.REVIEWS);
    if (path === "/api/reviews" && (request.method === "GET" || request.method === "HEAD")) {
      const body = await listApproved(env.REVIEWS);
      return json(request.method === "HEAD" ? null : body);
    }
    if (path === "/api/reviews" && request.method === "POST") return postReview(request, env, url);
    if (photoId && (request.method === "GET" || request.method === "HEAD")) {
      if (!ID_RE.test(photoId[1])) return json({ error: "not_found" }, 404);
      if (request.method === "HEAD") {
        const row = await env.REVIEWS.prepare(
          "SELECT photo_jpeg FROM reviews WHERE id = ? AND status = 'approved'",
        ).bind(photoId[1]).first();
        if (!row || !row.photo_jpeg) return json({ error: "not_found" }, 404);
        return new Response(null, { status: 200, headers: { "content-type": "image/jpeg", "x-content-type-options": "nosniff" } });
      }
      return photoResponse(env.REVIEWS, photoId[1]);
    }
    if (path === "/api/admin/reviews" && request.method === "GET") {
      const out = await env.REVIEWS.prepare(
        `SELECT id, created_at, status, rating, display_name, organisation, role, comment, email,
                CASE WHEN photo_jpeg IS NOT NULL AND length(photo_jpeg) > 0 THEN 1 ELSE 0 END AS has_photo
         FROM reviews ORDER BY created_at DESC LIMIT 100`,
      ).bind().all();
      return json({ reviews: (out.results || []).map(adminReview) });
    }
    if (adminId && request.method === "POST") {
      let body;
      try {
        body = await request.json();
      } catch {
        return json({ error: "invalid_json" }, 400);
      }
      if (!body || (body.status !== "approved" && body.status !== "rejected")) return json({ error: "invalid_status" }, 400);
      const existing = await env.REVIEWS.prepare("SELECT id, status FROM reviews WHERE id = ?").bind(adminId[1]).first();
      if (!existing) return json({ error: "not_found" }, 404);
      await env.REVIEWS.prepare("UPDATE reviews SET status = ? WHERE id = ?").bind(body.status, adminId[1]).run();
      return json({ id: adminId[1], status: body.status });
    }
    return json({ error: "method_not_allowed" }, 405);
  } catch {
    return json({ error: "storage_unavailable" }, 503);
  }
}
