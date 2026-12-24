# -*- coding: utf-8 -*-
"""Generate /governance/ and /implementations/ from repository sources."""
import json, os, shutil
from sitelib import *

GH = "https://github.com/LinespottingOrg/AgentHandelStandard"


def _registry():
    return json.load(open(os.path.join(ROOT, "implementations", "registry.json"), encoding="utf-8"))


def build_governance():
    body = """
    <h2 id="status">Three critical tracks</h2>
    <div class="table-wrap">
    <table>
      <thead><tr><th>Track</th><th>Status</th></tr></thead>
      <tbody>
        <tr><td>ISO proposal</td><td>Proposed via SIS (Swedish Institute for Standards) to ISO/TC 321. NWIP stage. Not an approved ISO standard.</td></tr>
        <tr><td>Independent governance</td><td>Open governance framework published. Recruiting independent TSC members and founding organizations.</td></tr>
        <tr><td>International adoption</td><td>Not yet established. Seeking independent implementations and interop partners.</td></tr>
      </tbody>
    </table>
    </div>
    <p>SACP is an open draft, version 1.5.0-draft, under the Apache License 2.0. It is not an ISO standard and not a W3C standard.</p>
    <h2 id="governance">Governance framework</h2>
    <p>The repository publishes a multi-vendor Technical Steering Committee charter, voting rules, conflict-of-interest rules, and transition milestones from LineSpotting AB stewardship. Independent TSC seats are not filled. No founding consortium is claimed.</p>
    <p>Once TSC seats are filled at Milestone 2, LineSpotting AB cannot unilaterally break protocol stability.</p>
    <h2 id="levels">Three-level conformance</h2>
    <ul class="clean">
      <li><strong>Level 1: SACP Compatible.</strong> Implements discovery, catalog, pricing, shipping, and checkout schemas.</li>
      <li><strong>Level 2: SACP Verified.</strong> Passes automated interoperability, security, and transaction lifecycle tests.</li>
      <li><strong>Level 3: SACP Trusted Commerce.</strong> Demonstrates signed authority, transaction integrity, consent, dispute handling, and refund interoperability.</li>
    </ul>
    <p>Protocol authorship and certification are separate roles. The intended transition moves verification from LineSpotting AB to independent testing organizations. That transition is not complete. A self-run report is not a certificate. The LineSpotting AB Verification Mark is not independent certification and not an ISO certification.</p>
    <h2 id="core">Global core and regional extensions</h2>
    <p>The global core is product identifiers, catalog, pricing and currency, shipping quotes, checkout lifecycle, and transaction authority. Regional extensions cover national tax, local payment methods such as Swish and IBAN/SEPA, local identity such as BankID, regional delivery, local consumer law, and regional compliance.</p>
    <p>Implement once. Sell to every AI agent. A merchant can expose one underlying commerce system through a SACP adapter and, if the merchant chooses, through UCP or ACP adapters. SACP does not require replacing UCP or ACP.</p>
    <h2 id="rfc">RFC process</h2>
    <p>Normative changes use a public RFC lifecycle: draft, comment-period, then accepted, rejected, or superseded. Minimum comment windows and consensus rules are in the RFC README.</p>
    <h2 id="w3c">W3C Community Group</h2>
    <p>A draft charter is published. No W3C Community Group has been proposed or launched. Launch waits for five or more founding participants from distinct organizations.</p>
    <h2 id="roadmap">Five-phase standardization roadmap</h2>
    <ol class="clean">
      <li><strong>Phase 1: Credibility.</strong> Publish the open draft, schemas, governance framework, and conformance suite. Current phase.</li>
      <li><strong>Phase 2: Interoperability.</strong> Independent parties run the suite and publish discovery-to-handoff logs.</li>
      <li><strong>Phase 3: Industry support.</strong> Recruit 10 to 20 founding organizations across e-commerce platforms, payment providers and banks, AI agent developers, merchant associations, consumer protection organizations, standards organizations, and independent security experts. None are named today.</li>
      <li><strong>Phase 4: Formal ISO/SIS progression.</strong> Continue the NWIP path through SIS to ISO/TC 321. This is not an approved ISO standard.</li>
      <li><strong>Phase 5: Independent international certification.</strong> Independent testing organizations certify implementations. This phase is not established.</li>
    </ol>
    <h2 id="limits">Honest limitation</h2>
    <p>Current first-party reference plugins return a checkout URL. They do not complete the full order, cancellation, and refund lifecycle directly. End-to-end interoperability is proved with the conformance suite and the implementations matrix, not by a checkout URL alone.</p>
    <h2 id="docs">Repository documents</h2>
    <ul class="clean">
      <li><a href="%s/blob/main/GOVERNANCE.md">GOVERNANCE.md</a></li>
      <li><a href="%s/blob/main/CONTRIBUTING.md">CONTRIBUTING.md</a></li>
      <li><a href="%s/blob/main/DCO.md">DCO.md</a></li>
      <li><a href="%s/blob/main/SECURITY.md">SECURITY.md</a></li>
      <li><a href="%s/blob/main/CODE_OF_CONDUCT.md">CODE_OF_CONDUCT.md</a></li>
      <li><a href="%s/blob/main/STANDARDS_ALIGNMENT.md">STANDARDS_ALIGNMENT.md</a></li>
      <li><a href="%s/blob/main/docs/architecture-core-extensions.md">Global core and regional extensions</a></li>
      <li><a href="%s/blob/main/docs/security-consumer-protection.md">Security and consumer protection checklist</a></li>
      <li><a href="%s/blob/main/rfcs/README.md">RFC process</a></li>
      <li><a href="%s/blob/main/governance/w3c-community-group-charter.md">Draft W3C Community Group charter</a></li>
      <li><a href="%s/blob/main/conformance/README.md">Conformance suite</a></li>
      <li><a href="/implementations/">Implementations</a></li>
    </ul>
    <p>Contact: info@linespotting.com</p>
    """.replace("%s", GH)
    desc = (
        "Governance framework for the Standard Agent Commerce Protocol (SACP). "
        "ISO proposal: Proposed via SIS, not an approved ISO standard. "
        "Independent governance: framework published, recruiting TSC members. "
        "International adoption: not yet established."
    )
    html = page(
        "en",
        "/governance/",
        "Governance: Standard Agent Commerce Protocol (SACP)",
        desc,
        "Governance",
        "Open governance framework for the SACP open draft. Not an ISO standard. Independent multi-vendor governance is not yet in force.",
        body,
        h1="Governance",
        note="LineSpotting AB · 1.5.0-draft. Open draft. Not an ISO standard.",
        alt={"en": "https://standardagentcommerceprotocol.org/governance/", "x-default": "https://standardagentcommerceprotocol.org/governance/"},
    )
    wr(Z + "/governance/index.html", html)


def build_implementations():
    reg = _registry()
    rows = []
    for item in reg["first_party_reference"]:
        origin = item.get("origin")
        origin_html = ('<a href="%s">%s</a>' % (esc(origin), esc(origin))) if origin else "listed in the repository"
        rows.append(
            "<tr><td>%s</td><td>%s</td><td>%s</td><td>%s</td></tr>"
            % (esc(item["name"]), esc(item["kind"]), origin_html, esc(item.get("advertised_version") or "see notes"))
        )
    body = """
    <p>SACP is an open draft, version 1.5.0-draft, under the Apache License 2.0. It is not an ISO standard. International adoption is not yet established.</p>
    <p>Machine-readable registry: <a href="/files/implementations.json">implementations.json</a>.</p>
    <h2 id="first-party">First-party reference implementations</h2>
    <p>These listings are LineSpotting AB reference implementations already named in this repository. They are not independent third-party adoption. Live shops on the test-shops list currently advertise draft 1.5.0.</p>
    <div class="table-wrap">
    <table>
      <thead><tr><th>Name</th><th>Kind</th><th>Origin</th><th>Advertised version</th></tr></thead>
      <tbody>
        %s
      </tbody>
    </table>
    </div>
    <p>The ten shop plugins are closed software. Each returns a checkout URL. They do not create an order and they do not charge a card. They do not complete the full order, cancellation, and refund lifecycle directly.</p>
    <h2 id="independent">Independent third-party implementations</h2>
    <p>These listings are independent of LineSpotting AB. Status is recorded only from checks that were actually run. A listing is not an endorsement. Independent shop listings remain in validation or live discovery unless a shop conformance check passed. An experimental adapter listing is not a conformance pass and not an interop pass.</p>
    INDEPENDENT_TABLE
    INTEROP_DETAIL
    <p>Open call: submit an independent implementation and a conformance report. See the submission guide in the repository and the GitHub issue form.</p>
    <ul class="clean">
      <li><a href="%s/blob/main/implementations/SUBMIT.md">Submission guide</a></li>
      <li><a href="%s/issues/new?template=submit-implementation.yml">Submit an implementation</a></li>
      <li><a href="%s/blob/main/conformance/README.md">Conformance suite</a></li>
      <li><a href="%s/blob/main/conformance/interop-test-template.md">Interop Test #1 protocol template</a></li>
    </ul>
    <h2 id="interop">Interoperability matrix</h2>
    INTEROP_MATRIX
    <p>Contact: info@linespotting.com</p>
    """.replace("%s", "\n        ".join(rows), 1).replace("%s", GH)
    independent_rows = []
    for item in reg.get("independent_third_party") or []:
        origin = item.get("origin") or ""
        cli = item.get("conformance_cli") or {}
        interop = item.get("interop_test_1") or {}
        cli_text = "pending"
        if cli:
            cli_text = "%s; pass %s, fail %s, skip %s, warn %s" % (
                cli.get("result") or "unknown",
                (cli.get("counts") or {}).get("pass", ""),
                (cli.get("counts") or {}).get("fail", ""),
                (cli.get("counts") or {}).get("skip", ""),
                (cli.get("counts") or {}).get("warn", ""),
            )
        elif interop:
            cli_text = "Interop Test #1 %s; checkout_id %s" % (
                interop.get("verdict") or "recorded",
                interop.get("checkout_id") or "",
            )
        elif item.get("checked_result"):
            cli_text = item.get("checked_result")
        elif item.get("status") == "experimental":
            cli_text = "experimental adapter (not yet tested for conformance/interop)"
        independent_rows.append(
            "<tr><td>%s</td><td>%s</td><td><a href=\"%s\">%s</a></td><td>%s</td><td>%s</td></tr>"
            % (
                esc(item.get("organization") or item.get("name") or ""),
                esc(item.get("role") or item.get("kind") or ""),
                esc(origin),
                esc(origin),
                esc(item.get("status") or ""),
                esc(cli_text),
            )
        )
    if independent_rows:
        independent_html = (
            '<div class="table-wrap">\n    <table>\n'
            "      <thead><tr><th>Organization</th><th>Role</th><th>Origin</th><th>Status</th><th>Checked result</th></tr></thead>\n"
            "      <tbody>\n        %s\n      </tbody>\n    </table>\n    </div>"
            % "\n        ".join(independent_rows)
        )
    else:
        independent_html = "<p>None. This section is empty on purpose. No external company is listed as an implementer or endorser.</p>"
    detail_html = ""
    matrix_html = (
        "<p>No independent interop run is published. First-party reference shops and independent listings are above. "
        "A verified two-party run uses the Interop Test #1 template: discovery, JWKS, catalog, shipping, and handoff, with pass, fail, skip, or warn per step.</p>"
    )
    runs = reg.get("interop_runs") or []
    if runs:
        run_rows = []
        details = []
        for run in runs:
            shops = ", ".join(
                "%s (%s)" % (shop.get("origin"), shop.get("role"))
                for shop in (run.get("shops") or [])
            )
            run_rows.append(
                "<tr><td>%s</td><td>%s</td><td>%s</td><td>%s</td><td>%s</td><td>%s</td></tr>"
                % (
                    esc(run.get("name") or ""),
                    esc(run.get("client") or ""),
                    esc(shops),
                    esc(run.get("date") or ""),
                    esc(run.get("verdict") or ""),
                    esc(run.get("checkout_id") or ""),
                )
            )
            json_href = run.get("published_json") or ""
            md_href = run.get("published_markdown") or ""
            details.append(
                "<p><strong>%s: %s</strong> on %s. Client %s, agent identity <code>%s</code>. "
                "Shops tested: %s. checkout_id <code>%s</code>. "
                "Reports: <a href=\"%s\">JSON</a> and <a href=\"%s\">Markdown</a>. %s</p>"
                % (
                    esc(run.get("name") or "Interop run"),
                    esc(run.get("verdict") or ""),
                    esc(run.get("date") or ""),
                    esc(run.get("client") or ""),
                    esc(run.get("agent_id") or ""),
                    esc(shops),
                    esc(run.get("checkout_id") or ""),
                    esc(json_href),
                    esc(md_href),
                    esc(run.get("notes") or ""),
                )
            )
        matrix_html = (
            "<p>A verified two-party run uses the Interop Test #1 template. "
            "The published run below used an independent client and first-party reference shops. "
            "International adoption is not yet established.</p>\n"
            '    <div class="table-wrap">\n    <table>\n'
            "      <thead><tr><th>Run</th><th>Client</th><th>Shops</th><th>Date</th><th>Verdict</th><th>checkout_id</th></tr></thead>\n"
            "      <tbody>\n        %s\n      </tbody>\n    </table>\n    </div>\n    %s"
            % ("\n        ".join(run_rows), "\n    ".join(details))
        )
        client = next((item for item in (reg.get("independent_third_party") or []) if item.get("id") == "x402delivery"), None)
        if client and client.get("interop_test_1"):
            interop = client["interop_test_1"]
            steps = "".join("<li>%s</li>" % esc(step) for step in (interop.get("steps") or []))
            detail_html = (
                '<h3 id="x402delivery">x402delivery Interop Test #1 PASS</h3>\n'
                "    <p>Independent agent client <code>x402delivery</code> (Script Master Labs, Timothy Walton) recorded Interop Test #1 PASS on %s. "
                "Agent identity <code>%s</code>. JWKS <a href=\"%s\">%s</a>. Ed25519 kid <code>%s</code>. "
                "Primary shop <a href=\"%s\">%s</a>. Discovery shop <a href=\"%s\">%s</a>. "
                "Timothy Walton granted permission on 2026-12-24 to publish the signed report.</p>\n"
                "    <ul class=\"clean\">%s</ul>\n"
                "    <p>Signed prepare returned checkout_id <code>%s</code> with status awaiting_human. Signed cancel returned cancelled. "
                "No confirm or capture. No order placed. USD 0.00 spent. The shops tested are first-party LineSpotting AB reference shops.</p>"
                % (
                    esc(interop.get("date") or ""),
                    esc(client.get("agent_id") or ""),
                    esc(client.get("jwks_url") or ""),
                    esc(client.get("jwks_url") or ""),
                    esc((client.get("key") or {}).get("kid") or ""),
                    esc(interop.get("primary_shop") or ""),
                    esc(interop.get("primary_shop") or ""),
                    esc(interop.get("discovery_shop") or ""),
                    esc(interop.get("discovery_shop") or ""),
                    steps,
                    esc(interop.get("checkout_id") or ""),
                )
            )
    adapter = next((item for item in (reg.get("independent_third_party") or []) if item.get("id") == "commercegov-sacp"), None)
    if adapter:
        origin = adapter.get("origin") or ""
        adapter_html = (
            '<h3 id="commercegov-sacp">CommerceGov SACP adapter</h3>\n'
            "    <p>Independent third-party experimental adapter <code>CommerceGov SACP adapter</code> "
            "(<code>vermanthegreat/commercegov-sacp</code>, Nikola Milic). "
            "Repository <a href=\"%s\">%s</a>. License Apache-2.0. "
            "Listed on %s with permission from Nikola Milic. "
            "Public GitHub repository checked on %s: HTTP %s, default branch %s, not archived, last pushed %s. "
            "This listing is an experimental adapter (not yet tested for conformance/interop). "
            "No live SACP shop endpoint or conformance CLI run has been verified. "
            "It is not a conformance pass, not an Interop Test #1 pass, and not an ISO standard.</p>"
            % (
                esc(origin),
                esc(origin),
                esc(adapter.get("listed") or ""),
                esc(adapter.get("checked") or ""),
                esc(str(adapter.get("github_http_status") or "")),
                esc(adapter.get("default_branch") or ""),
                esc(adapter.get("last_pushed") or ""),
            )
        )
        detail_html = (detail_html + "\n    " + adapter_html) if detail_html else adapter_html
    body = body.replace("INDEPENDENT_TABLE", independent_html).replace("INTEROP_DETAIL", detail_html).replace("INTEROP_MATRIX", matrix_html)
    desc = (
        "SACP implementations registry. First-party LineSpotting AB reference implementations are labeled as such. "
        "x402delivery recorded Interop Test #1 PASS on 2026-12-24. CommerceGov SACP adapter is listed as an experimental adapter and is not yet tested for conformance or interop. Other independent shop listings record in-validation or live-discovery status."
    )
    html = page(
        "en",
        "/implementations/",
        "Implementations: Standard Agent Commerce Protocol (SACP)",
        desc,
        "Implementations",
        "Honest registry of SACP implementations. First-party reference implementations are labeled. x402delivery recorded Interop Test #1 PASS. CommerceGov SACP adapter is listed as an experimental adapter. Other independent listings record checked status.",
        body,
        h1="Implementations",
        note="LineSpotting AB · 1.5.0-draft. Open draft. Not an ISO standard.",
        alt={"en": "https://standardagentcommerceprotocol.org/implementations/", "x-default": "https://standardagentcommerceprotocol.org/implementations/"},
    )
    wr(Z + "/implementations/index.html", html)
    os.makedirs(Z + "/files", exist_ok=True)
    shutil.copyfile(os.path.join(ROOT, "implementations", "registry.json"), Z + "/files/implementations.json")
    src_dir = os.path.join(ROOT, "implementations", "interop")
    dst_dir = os.path.join(Z, "files", "interop")
    os.makedirs(dst_dir, exist_ok=True)
    if os.path.isdir(src_dir):
        for name in sorted(os.listdir(src_dir)):
            src = os.path.join(src_dir, name)
            if os.path.isfile(src):
                shutil.copyfile(src, os.path.join(dst_dir, name))


def _en_alt(path):
    url = "https://standardagentcommerceprotocol.org" + path
    return {"en": url, "x-default": url}


def build_security():
    body = """
    <p>SACP is an open draft, version 1.5.0-draft, under the Apache License 2.0. It is not an ISO standard.</p>
    <p>The merchant stays merchant of record. A SACP handoff does not move that role to the protocol publisher, the agent, or this site. The buyer pays the merchant. The merchant issues the receipt.</p>
    <p>When the REST profile is advertised, checkout calls are signed with HTTP Message Signatures as specified in RFC 9421. A valid signature identifies a key. It is not authority to buy. Authority stays in the signed mandate.</p>
    <h2 id="disclosure">Responsible disclosure</h2>
    <p>Report suspected vulnerabilities privately to <a href="mailto:info@linespotting.com">info@linespotting.com</a>. Do not open a public issue for an unfixed vulnerability. This policy does not publish a phone contact.</p>
    <h2 id="docs">Repository documents</h2>
    <ul class="clean">
      <li><a href="https://github.com/LinespottingOrg/AgentHandelStandard/blob/main/SECURITY.md">SECURITY.md</a></li>
      <li><a href="https://github.com/LinespottingOrg/AgentHandelStandard/blob/main/docs/security-consumer-protection.md">Security and consumer protection checklist</a></li>
    </ul>
    <p>A passed checklist is not a certificate. Contact: info@linespotting.com</p>
    """
    desc = (
        "Security and consumer protection for the Standard Agent Commerce Protocol (SACP) open draft 1.5.0-draft. "
        "The merchant stays merchant of record. REST checkout calls use RFC 9421 signed handoff. "
        "Responsible disclosure: info@linespotting.com."
    )
    html = page(
        "en",
        "/security/",
        "Security: Standard Agent Commerce Protocol (SACP)",
        desc,
        "Security",
        "SACP security and consumer protection for the open draft. The merchant stays merchant of record. Not an ISO standard.",
        body,
        h1="Security",
        note="LineSpotting AB · 1.5.0-draft. Open draft. Not an ISO standard.",
        alt=_en_alt("/security/"),
    )
    wr(Z + "/security/index.html", html)


def build_conformance():
    body = """
    <p>SACP is an open draft, version 1.5.0-draft, under the Apache License 2.0. It is not an ISO standard.</p>
    <p>The conformance CLI is <code>conformance/cli.mjs</code>. It is a zero-dependency Node.js runner. It checks a shop against the schemas and OpenAPI profile in this repository, or it validates the versioned test vectors.</p>
    <p>Versioned vectors live in <code>conformance/vectors/1.5.0-draft/</code>. Each file names a layer, a schema, a document, and whether the document must be valid or invalid.</p>
    <p>Interop Test #1 is the published two-party template: discovery, JWKS (JSON Web Key Set), catalog, shipping, and handoff, with pass, fail, skip, or warn per step. A self-run report is not independent certification.</p>
    <h2 id="docs">Repository documents</h2>
    <ul class="clean">
      <li><a href="https://github.com/LinespottingOrg/AgentHandelStandard/blob/main/conformance/README.md">Conformance suite</a></li>
      <li><a href="https://github.com/LinespottingOrg/AgentHandelStandard/blob/main/conformance/interop-test-template.md">Interop Test #1 protocol template</a></li>
      <li><a href="/implementations/">Implementations</a></li>
    </ul>
    <p>Contact: info@linespotting.com</p>
    """
    desc = (
        "Conformance suite for the Standard Agent Commerce Protocol (SACP) open draft 1.5.0-draft. "
        "CLI conformance/cli.mjs, versioned test vectors, and the Interop Test #1 template."
    )
    html = page(
        "en",
        "/conformance/",
        "Conformance: Standard Agent Commerce Protocol (SACP)",
        desc,
        "Conformance",
        "How to run the SACP conformance CLI, test vectors, and Interop Test #1. A self-run report is not a certificate. Not an ISO standard.",
        body,
        h1="Conformance",
        note="LineSpotting AB · 1.5.0-draft. Open draft. Not an ISO standard.",
        alt=_en_alt("/conformance/"),
    )
    wr(Z + "/conformance/index.html", html)


def build_current_draft():
    body = """
    <p>SACP is an open draft, version 1.5.0-draft, under the Apache License 2.0. It is not an ISO standard.</p>
    <p>This page is the current open draft snapshot. It is not a frozen checksum copy. Frozen copies of earlier drafts stay on <a href="/versions/">Versions</a>.</p>
    <ul class="clean">
      <li>Living specification: <a href="/spec/">OpenAPI</a></li>
      <li>Implementations registry: <a href="/files/implementations.json">implementations.json</a></li>
      <li>Source repository: <a href="https://github.com/LinespottingOrg/AgentHandelStandard">LinespottingOrg/AgentHandelStandard</a></li>
    </ul>
    <p>Contact: info@linespotting.com</p>
    """
    desc = (
        "Current open draft snapshot of the Standard Agent Commerce Protocol (SACP) 1.5.0-draft. "
        "OpenAPI, implementations registry, and the source repository. Not an ISO standard."
    )
    html = page(
        "en",
        "/versions/1.5.0-draft/",
        "1.5.0-draft: Standard Agent Commerce Protocol (SACP)",
        desc,
        "Current draft",
        "Current open draft snapshot of SACP 1.5.0-draft. Open draft. Not an ISO standard.",
        body,
        h1="1.5.0-draft",
        note="LineSpotting AB · 1.5.0-draft. Open draft. Not an ISO standard.",
        alt=_en_alt("/versions/1.5.0-draft/"),
    )
    wr(Z + "/versions/1.5.0-draft/index.html", html)


if __name__ == "__main__":
    build_governance()
    build_implementations()
    build_security()
    build_conformance()
    build_current_draft()
