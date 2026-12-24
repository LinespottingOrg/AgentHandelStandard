# Submit an implementation

SACP is an open draft, version `1.5.0-draft`, under the Apache License 2.0. It is not an ISO standard.

International adoption is not yet established. This guide is an open call for independent implementations.

## Who may submit

Any developer or organization that actually runs SACP. Do not submit a listing for an organization that has not implemented the draft.

LineSpotting AB first-party shops and plugins are already labeled as first-party reference implementations. They are not independent third-party listings.

## What to send

1. Open the GitHub issue form `submit-implementation.yml` on https://github.com/LinespottingOrg/AgentHandelStandard
2. Name the implementation, the public origin or repository, and the draft version advertised
3. Attach or link the conformance CLI JSON report and Markdown summary
4. State whether the implementation is a shop, client, adapter, or other
5. State the highest level claimed: Level 1 Compatible, Level 2 Verified, or Level 3 Trusted Commerce
6. Sign off that the listing is accurate

Run the suite as described in [conformance/README.md](../conformance/README.md).

For a two-party discovery-to-handoff run, use [conformance/interop-test-template.md](../conformance/interop-test-template.md).

## What maintainers will do

A listing is added to `implementations/registry.json` only after the submission is reviewed. A missing report stays unlisted. A first-party shop is never relabeled as independent.

Contact: info@linespotting.com
