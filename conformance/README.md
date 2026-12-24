# SACP conformance suite

SACP is an open draft, version `1.5.0-draft`, under the Apache License 2.0. It is not an ISO standard.

This directory contains a zero-dependency Node.js runner that checks a shop against the schemas and OpenAPI profile in this repository.

A self-run report is not independent certification. Independent certification is not established. See [GOVERNANCE.md](../GOVERNANCE.md).

## Levels

| Level | Name | Meaning |
| --- | --- | --- |
| 1 | SACP Compatible | Discovery, catalog, pricing, shipping, and checkout schemas |
| 2 | SACP Verified | Automated interoperability, security, and transaction lifecycle tests the suite can run |
| 3 | SACP Trusted Commerce | Signed authority, transaction integrity, consent, dispute handling, and refund interoperability |

Current first-party reference plugins return a checkout URL. They do not complete the full order, cancellation, and refund lifecycle directly. A checkout URL alone is not Level 3.

## Run locally

Node.js 20 or later. No npm install is required.

Validate the versioned vectors:

```
node conformance/cli.mjs --vectors --json-out report.json --md-out report.md
```

Probe a shop:

```
node conformance/cli.mjs --url https://shop.example --json-out report.json --md-out report.md
```

The CLI writes a machine-readable JSON report and a Markdown summary with pass, fail, skip, and warn per check, the SACP version, the timestamp, and the tested URL.

Exit code 0 means no check failed. Skip and warn do not fail the process.

## Self-test

```
node --test conformance/test/selftest.mjs
```

The self-test validates vectors, starts local valid and invalid fixtures, and checks JSON and Markdown output.

## CI

GitHub Actions runs the self-test on every push and pull request. See `.github/workflows/ci.yml`.

A merchant CI job can run the same two commands and archive `report.json` and `report.md`.

## Vectors

Versioned vectors live in `conformance/vectors/1.5.0-draft/`. Each file names a layer, a schema, a document, and whether the document must be valid or invalid.

Layers:

1. Discovery, including JWKS
2. Catalog, including pagination fields
3. Shipping quote schema
4. Handoff, including Swish and IBAN examples
5. Extensions, including REST level and version format

## Honest limits

- Unsigned live checkout is skipped when the shop returns 401 or 403. Schema checks for checkout still run offline against vectors.
- The paid sandbox may return 402 without a key. That is recorded as skip.
- Passing this suite does not list a shop as an independent implementation. Submit a listing through [implementations/SUBMIT.md](../implementations/SUBMIT.md).
