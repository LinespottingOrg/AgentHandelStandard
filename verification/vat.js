// VAT for the SACP Verification Stamp. Seller: LineSpotting AB, Sweden (org 559090-0253).
// Standard rates checked 2026-12. EU B2B outside Sweden with a VIES-valid number: reverse charge.
// EU B2C: VAT_B2C_MODE "home" (Swedish 25 %, below the EUR 10 000 EU distance-sales threshold)
// or "oss" (the customer's country rate, One-Stop Shop). Outside the EU: no EU VAT.
export const NET_CENTS = 1000; // 10.00 USD
export const RATES = {
  AT: 20, BE: 21, BG: 20, HR: 25, CY: 19, CZ: 21, DK: 25, EE: 24, FI: 25.5, FR: 20, DE: 19, GR: 24,
  HU: 27, IE: 23, IT: 22, LV: 21, LT: 21, LU: 17, MT: 18, NL: 21, PL: 23, PT: 23, RO: 21, SK: 23,
  SI: 22, ES: 21, SE: 25,
};
export const EU = new Set(Object.keys(RATES));
export function viesCountry(cc) {
  return cc === "GR" ? "EL" : cc;
}
export function normaliseVat(cc, raw) {
  let v = String(raw || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
  const p = viesCountry(cc);
  if (v.startsWith(p)) v = v.slice(p.length);
  return v;
}
export async function checkVies(cc, number, fetchImpl = fetch) {
  try {
    const r = await fetchImpl("https://ec.europa.eu/taxation_customs/vies/rest-api/check-vat-number", {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json" },
      body: JSON.stringify({ countryCode: viesCountry(cc), vatNumber: number }),
    });
    if (!r.ok) return { checked: false, valid: false, error: "vies_http_" + r.status };
    const j = await r.json();
    if (j.actionSucceed === false || j.errorWrappers || typeof j.valid !== "boolean") return { checked: false, valid: false, error: ((j.errorWrappers || [])[0] || {}).error || "vies_error" };
    return { checked: true, valid: !!j.valid, name: j.name || null, request_date: j.requestDate || null, consultation: j.requestIdentifier || null };
  } catch (e) {
    return { checked: false, valid: false, error: "vies_unreachable" };
  }
}
export function quote({ country, customerType, vatValid, mode = "home" }) {
  const cc = String(country || "").toUpperCase();
  let rate = 0, treatment = "outside_eu", note = "Outside the scope of EU VAT. Local tax rules in the customer's country may apply.";
  if (cc === "SE") {
    rate = 25; treatment = "se_vat"; note = "Swedish VAT 25 %.";
  } else if (EU.has(cc)) {
    if (customerType === "business" && vatValid) {
      rate = 0; treatment = "reverse_charge"; note = "Reverse charge: the customer accounts for VAT (Article 196, Council Directive 2006/112/EC).";
    } else if (mode === "oss") {
      rate = RATES[cc]; treatment = "oss"; note = `VAT ${rate} % of ${cc} (EU One-Stop Shop).`;
    } else {
      rate = 25; treatment = "se_vat_eu_b2c"; note = "Swedish VAT 25 % (EU distance sales below the EUR 10 000 threshold).";
    }
  }
  const vat = Math.round((NET_CENTS * rate) / 100);
  return { net_cents: NET_CENTS, vat_rate: rate, vat_cents: vat, total_cents: NET_CENTS + vat, currency: "USD", treatment, note };
}
export function money(cents) {
  return (cents / 100).toFixed(2);
}
