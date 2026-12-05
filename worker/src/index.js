// Shared criteria list for the CBB Totals site.
//
// Every request needs the shared login: header "Authorization: Basic base64(user:pass)", checked against the
// AUTH_USER / AUTH_PASS secrets (set with `npx wrangler secret put`, never in the repo). No secrets set -> everything
// is refused, so a fresh deploy is never left open.
//
//   GET    /criteria        -> { items: [...] }   (items is null until the site seeds it)
//   PUT    /criteria        body { items: [...] } replace the whole list (seeding / import)
//   PUT    /criteria/:id    body { item: {...} }  add or update one criteria
//   DELETE /criteria/:id                         remove one
// Every write answers with the full list: { items: [...] }.

const KEY = "criteria";
const FIELDS = ["diff", "l10_over_count", "l10_over_pct"];
const OPS = [">", ">=", "<", "<="];
const STATUSES = ["starred", "normal", "hidden"];
const MAX_ITEMS = 300;
const MAX_BODY = 200_000;

function str(v, max) { return typeof v === "string" && v.length <= max; }

// Returns a clean copy of one criteria, or throws with a message.
function clean(c) {
  if (!c || typeof c !== "object") throw new Error("criteria must be an object");
  if (!str(c.id, 64) || !c.id) throw new Error("bad id");
  if (c.name !== undefined && c.name !== null && !str(c.name, 80)) throw new Error("bad name");
  if (c.note !== undefined && c.note !== null && !str(c.note, 40)) throw new Error("bad note");
  if (c.direction !== "O" && c.direction !== "U") throw new Error("direction must be O or U");
  if (!STATUSES.includes(c.status)) throw new Error("bad status");
  if (!Array.isArray(c.conditions) || c.conditions.length < 1 || c.conditions.length > 3) throw new Error("1 to 3 conditions");
  const seen = new Set();
  const conditions = c.conditions.map((k) => {
    if (!k || !FIELDS.includes(k.field) || !OPS.includes(k.op) || typeof k.value !== "number" || !Number.isFinite(k.value)) {
      throw new Error("bad condition");
    }
    if (seen.has(k.field)) throw new Error("one condition per field");
    seen.add(k.field);
    return { field: k.field, op: k.op, value: k.value };
  });
  return { id: c.id, name: c.name || "", direction: c.direction, conditions, status: c.status, note: c.note ?? null };
}

// Constant-time check of the Authorization header (hashes first, so lengths don't leak).
async function authorized(req, env) {
  if (!env.AUTH_USER || !env.AUTH_PASS) return false;
  const given = req.headers.get("Authorization") || "";
  const want = "Basic " + btoa(String.fromCharCode(...new TextEncoder().encode(env.AUTH_USER + ":" + env.AUTH_PASS)));
  const enc = new TextEncoder();
  const [a, b] = await Promise.all([given, want].map((x) => crypto.subtle.digest("SHA-256", enc.encode(x))));
  const x = new Uint8Array(a), y = new Uint8Array(b);
  let diff = 0;
  for (let i = 0; i < x.length; i++) diff |= x[i] ^ y[i];
  return diff === 0;
}

function cleanList(items) {
  if (!Array.isArray(items) || items.length > MAX_ITEMS) throw new Error("items must be a list of up to " + MAX_ITEMS);
  const ids = new Set();
  return items.map((c) => {
    const x = clean(c);
    if (ids.has(x.id)) throw new Error("duplicate id " + x.id);
    ids.add(x.id);
    return x;
  });
}

export default {
  async fetch(req, env) {
    const origin = req.headers.get("Origin") || "";
    const allowed = (env.ALLOWED_ORIGINS || "").split(",").map((s) => s.trim()).filter(Boolean);
    const cors = {
      "Access-Control-Allow-Origin": allowed.includes(origin) ? origin : (allowed[0] || ""),
      "Access-Control-Allow-Methods": "GET, PUT, DELETE, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type, Authorization",
      "Vary": "Origin",
    };
    const reply = (body, status = 200) =>
      new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json", "Cache-Control": "no-store" } });

    if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });

    // No WWW-Authenticate header on purpose: the site shows its own login box instead of the browser's popup.
    if (!(await authorized(req, env))) return reply({ error: "login required" }, 401);

    const parts = new URL(req.url).pathname.split("/").filter(Boolean);
    if (parts[0] !== "criteria" || parts.length > 2) return reply({ error: "not found" }, 404);
    const id = parts[1] ? decodeURIComponent(parts[1]) : null;

    try {
      let body = null;
      if (req.method === "PUT") {
        const raw = await req.text();
        if (raw.length > MAX_BODY) return reply({ error: "too big" }, 413);
        body = JSON.parse(raw);
      }
      const items = await env.CRITERIA.get(KEY, "json");

      if (req.method === "GET" && !id) return reply({ items });

      let next;
      if (req.method === "PUT" && !id) {
        next = cleanList(body && body.items);
      } else if (req.method === "PUT" && id) {
        const item = clean(body && body.item);
        if (item.id !== id) return reply({ error: "id mismatch" }, 400);
        next = (items || []).slice();
        const i = next.findIndex((c) => c.id === id);
        if (i >= 0) next[i] = item; else next.push(item);
        next = cleanList(next);
      } else if (req.method === "DELETE" && id) {
        next = (items || []).filter((c) => c.id !== id);
      } else {
        return reply({ error: "method not allowed" }, 405);
      }
      await env.CRITERIA.put(KEY, JSON.stringify(next));
      return reply({ items: next });
    } catch (e) {
      return reply({ error: e.message || "bad request" }, 400);
    }
  },
};
