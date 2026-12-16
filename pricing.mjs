/**
 * The one price for this site.
 *
 * The Verification Mark and each shop plugin license are this amount per domain
 * per year, with no VAT line. Stripe and PayPal both charge that amount.
 * Stripe unit_amount is cents. PayPal fixed_price is major units.
 */
export const PRICE_AMOUNT = 10;
export const PRICE_CURRENCY = "USD";
export const PRICE_PERIOD = "year";

const PERIOD_SV = { year: "år" };
if (!PERIOD_SV[PRICE_PERIOD]) {
  throw new Error("pricing.mjs has no Swedish period for " + PRICE_PERIOD);
}

export const PRICE_CENTS = PRICE_AMOUNT * 100;
export const PRICE_VALUE = PRICE_AMOUNT.toFixed(2);
export const PRICE_CURRENCY_LOWER = PRICE_CURRENCY.toLowerCase();
export const PRICE_LABEL = PRICE_AMOUNT + " " + PRICE_CURRENCY;
export const PRICE_EN = PRICE_LABEL + " per domain per " + PRICE_PERIOD;
export const PRICE_SV = PRICE_LABEL + " per domän och " + PERIOD_SV[PRICE_PERIOD];
export const PAYPAL_INTERVAL_UNIT = PRICE_PERIOD === "year" ? "YEAR" : PRICE_PERIOD.toUpperCase();

/**
 * One-time upgrade of the spec version a certificate already paid for, per domain.
 * This is not the yearly subscription price. Stripe unit_amount is cents.
 * PayPal orders use UPGRADE_VALUE in major units. 1000 cents is 10 USD.
 */
export const UPGRADE_CENTS = 1000;
export const UPGRADE_VALUE = (UPGRADE_CENTS / 100).toFixed(2);
