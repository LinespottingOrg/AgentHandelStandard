// One place for the public name and the canonical host of the verification service.
// Change these (and redeploy) if the standard's name or canonical domain changes.
// The legal documents in docs/legal/ name the host in their text; their SHA-256 is what a
// customer accepts, so a host change there means a new dated version (tools/build-verification-legal.py).
export const CANONICAL_HOST = "agentictradestandard.org";
export const ORIGIN = "https://" + CANONICAL_HOST;
export const PRODUCT_NAME = "Agentic Trade Standard";
export const ACRONYM = "SACP";
export const LONG_NAME = "Standard Agent Commerce Protocol";
export const BRAND = PRODUCT_NAME + " (" + ACRONYM + ")";
export const SWEDISH_HOME = "https://agenthandelstandard.se/sv/";
export const ERROR_REGISTRY = "https://agenthandelstandard.se/api/#err-";
