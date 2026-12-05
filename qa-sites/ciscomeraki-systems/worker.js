import { createSacpAdapter } from "./sacp-adapter.js";

// SACP layer for the WooCommerce shop on ciscomeraki.systems (a real QA test site for the SACP
// Verification Stamp). It runs only on the zone routes /.well-known/sacp*, /.well-known/agent-commerce
// and /sacp/*; every other path stays on WordPress. Products come from the public WooCommerce Store API.
// The human handoff puts the item in the WooCommerce cart; the shop's own checkout takes payment.
const ORIGIN = "https://ciscomeraki.systems";
const STORE = ORIGIN + "/wp-json/wc/store/v1/products";
const CACHE_KEY = "catalog:v1";

const text = (html) => String(html || "").replace(/<[^>]*>/g, " ").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&#0?36;/g, "$").replace(/\s+/g, " ").trim();
const productId = (p) => (/^[A-Za-z0-9._-]{2,64}$/.test(p.sku || "") ? p.sku : "wc-" + p.id);

async function loadCatalog(env) {
  const cached = await env.SACP_KV.get(CACHE_KEY, "json");
  if (cached) return cached;
  const skus = {};
  for (let page = 1; page <= 10; page++) {
    const r = await fetch(STORE + "?per_page=100&page=" + page, { headers: { accept: "application/json", "user-agent": "SACP-adapter (ciscomeraki.systems)" } });
    if (!r.ok) break;
    const list = await r.json();
    if (!Array.isArray(list) || !list.length) break;
    for (const p of list) {
      if (p.type !== "simple" || !p.is_purchasable || !p.prices || p.prices.currency_code !== "USD") continue;
      const minor = Number(p.prices.currency_minor_unit || 2);
      const cents = Math.round(Number(p.prices.price) * Math.pow(10, 2 - minor));
      if (!Number.isFinite(cents) || cents <= 0) continue;
      const id = productId(p);
      skus[id] = {
        id, wooId: p.id, name: text(p.name).slice(0, 200), line: text(p.short_description || p.description).slice(0, 300) || undefined,
        priceOre: cents, inStock: !!p.is_in_stock, imageUrl: p.images && p.images[0] ? p.images[0].src : undefined, url: p.permalink,
      };
    }
    if (list.length < 100) break;
  }
  const cat = { brands: { meraki: { name: "Cisco Meraki", skus } } };
  if (Object.keys(skus).length) await env.SACP_KV.put(CACHE_KEY, JSON.stringify(cat), { expirationTtl: 3600 });
  return cat;
}

let sacp;
function adapter(env) {
  sacp ??= createSacpAdapter({
    kv: env.SACP_KV,
    publicOrigin: ORIGIN,
    shopName: "CISCO MERAKI (ciscomeraki.systems)",
    seller: { legal_name: "LineSpotting AB", org_number: "559090-0253", vat_number: null, country: "SE" },
    currency: "USD",
    vatRatePct: 0,
    termsUrl: ORIGIN + "/terms-page/",
    successPath: ORIGIN + "/cart/",
    shippingAtHandoff: true,
    singleItem: false,
    payCountries: ["SE"],
    handoffLabel: "Continue to the shop's checkout",
    getCatalog: async () => loadCatalog(env),
    createStripeCheckout: async (p) => {
      if (!p.items || p.items.length !== 1) return null; // the WooCommerce cart URL adds one product line
      const cat = await loadCatalog(env);
      const s = cat.brands.meraki.skus[p.items[0].sku];
      if (!s) return null;
      return { url: ORIGIN + "/cart/?add-to-cart=" + s.wooId + "&quantity=" + Math.max(1, Math.min(50, p.items[0].qty || 1)) };
    },
  });
  return sacp;
}

export default {
  async fetch(request, env, ctx) {
    const r = await adapter(env).handle(request, env, ctx);
    return r || fetch(request); // anything else falls through to WordPress
  },
};
