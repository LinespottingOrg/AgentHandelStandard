# SACP RFC process

SACP is an open draft, version `1.5.0-draft`, under the Apache License 2.0. It is not an ISO standard.

An RFC (Request for Comments) is the public path for a normative protocol change, a governance change, or a conformance-suite change.

Until the Technical Steering Committee seats in [GOVERNANCE.md](../GOVERNANCE.md) Milestone 2, LineSpotting AB records the outcome of an RFC. Recording an outcome is stewardship. It is not independent multi-vendor governance.

## Lifecycle

```
draft -> comment-period -> accepted
                       -> rejected
                       -> superseded
```

| State | Meaning |
| --- | --- |
| `draft` | The proposal is filed and numbered. It is not yet open for the timed comment window. |
| `comment-period` | The public comment window is open. |
| `accepted` | The change is accepted for a future draft revision. Acceptance is not an ISO or W3C adoption. |
| `rejected` | The change is declined. The RFC stays public with the reason. |
| `superseded` | A later RFC replaces this one. |

## How to file

1. Copy [0000-template.md](0000-template.md).
2. Open a pull request that adds `rfcs/NNNN-short-title.md`, or open the GitHub issue form `rfc-proposal.yml`.
3. Use the next unused number. `0000` is reserved for the template.
4. Sign off under the DCO. See [CONTRIBUTING.md](../CONTRIBUTING.md).

## Minimum public comment windows

| Kind | Minimum comment window |
| --- | --- |
| Editorial clarification with no wire change | 7 days |
| Additive optional field or extension | 14 days |
| New required behavior, security change, or governance change | 21 days |
| Breaking stability change | 28 days |

The window starts when the RFC enters `comment-period` and a public link is posted on the pull request or issue.

## Consensus rules

- Comments are public.
- Silence is not consent for a breaking change.
- After Milestone 2, acceptance of a normative RFC follows the TSC voting rules in GOVERNANCE.md.
- Before Milestone 2, the steward may accept an RFC only after the minimum window and a written summary of comments.
- An accepted RFC still has to land as a draft revision. SACP remains an open draft until a standards body adopts a later text.

## Numbering

RFC numbers are decimal and never reused. Rejected and superseded RFCs keep their numbers.
