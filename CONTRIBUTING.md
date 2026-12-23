# Contributing to SACP

Thank you for helping improve the Standard Agent Commerce Protocol (SACP). SACP is an open draft, version `1.5.0-draft`, under the Apache License 2.0. It is not an ISO standard.

Contact: info@linespotting.com

## Code of Conduct

Participation is covered by [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md).

## Developer Certificate of Origin

This project uses the Developer Certificate of Origin 1.1. The full text is in [DCO.md](DCO.md).

Every commit must include a sign-off:

```
Signed-off-by: Your Name <your.email@example.com>
```

Create signed-off commits with:

```
git commit -s
```

The sign-off certifies that you have the right to submit the work under the Apache License 2.0.

## Ways to contribute

- Open an issue for a defect, a question, or an interoperability report.
- Propose a normative or process change with the RFC template in [rfcs/0000-template.md](rfcs/0000-template.md). Follow [rfcs/README.md](rfcs/README.md).
- Submit an independent implementation with the GitHub issue form `submit-implementation.yml`. See [implementations/SUBMIT.md](implementations/SUBMIT.md).
- Run the conformance CLI and attach the JSON and Markdown reports. See [conformance/README.md](conformance/README.md).

Do not list an organization as an implementer or endorser unless that organization has submitted the listing.

## Workflow

1. Fork or branch from `main`.
2. Keep changes focused. Do not rewrite unrelated pages.
3. If you change schemas, examples, or the public site, run:

```
python tools/build_site.py
python tools/check_mark.py
python tools/check_site.py
node --test conformance/test/selftest.mjs
```

4. Open a pull request against `main`.
5. Describe the change, the draft version, and any conformance impact.

Normative protocol changes need an RFC unless the TSC later records a narrower editorial exception. Editorial fixes to docs may use a pull request alone.

## What this repository does not accept as fact

- Claims that SACP is an ISO standard, a W3C standard, or widely adopted
- Fabricated implementations, endorsements, quotes, or test results
- Phone numbers in public docs

## License

By contributing, you agree that your contribution is licensed under the Apache License 2.0, the same license as the open draft.
