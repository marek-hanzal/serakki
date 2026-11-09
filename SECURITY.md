# Security response and privacy operations

Internal operating procedure, updated 2026-11-09. **Marek Hanzal** owns intake,
assessment, reporting, user communication and the decision to publish a fix.
Engineering and security review provide technical evidence; they do not take over
that responsibility.

This procedure covers official desktop Mini and Serakki distributions, including
Studio, the packaged CLI, project MCP and bundled dependencies, as well as the
public website and inbound support mail. Marek also handles privacy requests
using the manual procedure below. Engineering supplies exact deployment,
storage and provider evidence before an operation.

Public security contact: **support@serakki.dev**, as stated in [EULA.md](EULA.md).
This file is internal to the private repository and is not an installer resource
or an additional customer support promise. [EULA.md](EULA.md),
[PLAYTEST.md](PLAYTEST.md) and [PRIVACY.md](PRIVACY.md) own the user-facing terms.

## Intake and initial assessment

1. Monitor the security contact and promptly assess reports and relevant upstream
   advisories. Continue accepting security reports for retired playtest builds;
   ending voluntary support does not itself end CRA reporting duties.
2. Keep a private case record: report receipt, when the relevant facts became
   known, affected versions/platforms, evidence, impact, decisions and actions.
   Preserve only necessary evidence and restrict access; do not publish unpatched
   reproduction details, credentials or user material in a public issue.
3. Assess each affected boundary separately. For a shipped product, establish
   whether it contains an actively exploited vulnerability, or a severe incident
   affects its security. An ordinary bug or
   advisory match is not automatically a reportable event. For component reports,
   check the shipped version, reachability and evidence of exploitation in the
   product: exploitation elsewhere in an upstream component does not by itself
   establish that Serakki has a reportable event. Apply paragraph 218 of the
   Commission guidance rather than assuming every upstream advisory needs filing.
4. Record each applicable awareness time and reasoned classification. Awareness
   arises when the prompt initial assessment establishes a reasonable degree of
   certainty that the reporting conditions are met, not when a formal investigation closes.
   If unsure about the threshold, obtain timely technical/legal input without
   silently allowing a deadline to expire or waiting for a patch.

## Website and support incidents

1. Record the exact environment, Bunny storage and pull zone, affected DNS or
   publication, and any related Resend mail records. Check deployed configuration
   and provider records. Record observations, uncertainty, affected data, the
   timeline and the containment decision.
2. Contain the affected access or publication. Where appropriate, remove the
   affected public object, purge its CDN cache, or restrict and rotate the exact
   compromised credential. Verify containment at the affected endpoint.
   Preserve necessary evidence before cleanup and keep credentials, active links
   and unrelated mail out of public reports.
3. Establish whether personal data suffered accidental or unlawful destruction,
   loss, alteration, disclosure or access. Assess confidentiality, integrity and
   availability, including an incident at a provider. A provider alert, service
   outage or software advisory alone does not establish a personal-data breach.
   Record awareness when the initial assessment establishes a reasonable degree
   of certainty that personal data were compromised; do not wait for a finished
   investigation or a provider's final report.
4. Document every established personal-data breach, its effects, risk assessment
   and response, including the reason when notification is unnecessary. Notify
   the competent supervisory authority without undue delay and, where feasible,
   within **72 hours of awareness**, unless risk to individuals is unlikely.
   If late, explain why. Send available information first and supplement it
   without undue further delay rather than waiting for complete evidence.
5. For Serakki's Czech establishment, use the current
   [ÚOOÚ breach instructions and form](https://uoou.gov.cz/profesional/poruseni-zabezpeceni-osobnich-udaju),
   normally through the identified official form or data box. Check the required
   submission method; an unsigned ordinary support email is not automatically a
   valid filing. Include the incident/data/affected-person scope, contact, likely
   consequences, containment and proposed measures. Preserve the submission and
   receipt. Reassess the competent authority if the establishment or processing
   arrangement changes.
6. If high risk to affected individuals is likely, inform them without undue
   delay in clear language, with the contact, likely consequences, measures and
   useful protective actions. Record any applicable Article 34 exception and its
   evidence; do not infer an exception merely because data were hosted in Europe.
   These are service/security notices, independent of marketing subscriptions.
7. Verify the correction, restore only the intended service and monitor the
   affected boundary. Coordinate necessary action with Bunny or Resend through their authenticated support channels. Record follow-up actions
   and close the case only after required notifications and verification.

GDPR and CRA have separate scope, thresholds, clocks and recipients. A website or mail
incident does not automatically trigger CRA reporting. Assess any affected
desktop product or remote processing necessary for its functions under the CRA
section as well; one notification does not replace the other.

## CRA reporting

Article 14 reporting applies from **11 September 2026** to products in scope,
including products placed on the market before 11 December 2027 and products no
longer supported. Main CRA product/support requirements have a separate
application date and transitional rules; this procedure does not declare a new
support period or certify conformity.

For a reportable event, submit without undue delay and within these outer limits:

| Submission | Actively exploited vulnerability | Severe security incident |
| --- | --- | --- |
| Early warning | 24 hours from awareness | 24 hours from awareness |
| Main notification | 72 hours from awareness | 72 hours from awareness |
| Final report | 14 days after a corrective or mitigating measure is available | One month after the main incident notification |

Use ENISA's [CRA Single Reporting Platform](https://portal.cra-srp.enisa.europa.eu/).
Marek uses his personal EU Login with MFA and selects the appropriate Czech CSIRT
coordinator for his establishment. EU Login can be prepared in advance; ENISA
advises registering the manufacturer association when a notification is needed.
Do not submit a fictitious incident to test the platform.

Provide the required information available at each stage, identify uncertainties
and update the same case as facts emerge. Keep submission receipts and the
awareness/deadline timeline. Inform impacted users, and where appropriate all
users, in a timely, risk-proportionate manner about the vulnerability or incident
and necessary protective actions; do not automatically wait for a patch or final
report.
Select a channel that reaches affected desktop users for the specific distribution and version.

## Correction and closure

- Determine the applicable security-update obligations and product/version scope.
  Assess actual exposure and choose an effective correction or mitigation; a newer
  dependency version alone is not proof that a shipped product needs a patch.
- Bind the correction to exact source, dependency and package versions. Follow
  [TESTING.md](wiki/_internal/engineering/testing.md) and [DEVELOPMENT.md](wiki/_internal/engineering/development.md) for focused evidence
  and native packaging verification. Record skipped platforms and unresolved
  risks; a source change alone is not a delivered fix.
- Give affected users clear version and installation/mitigation instructions.
  Assess disclosure timing before publishing technical details. Where the CRA
  vulnerability-handling requirements apply, provide the required security
  updates free of charge, disclose fixed vulnerabilities as required and retain
  issued updates for the applicable period. Do not gate an owed security fix on
  purchasing new content.
- Complete required follow-up reports and retain the private evidence of actions
  and decisions. Review the procedure after a material incident or relevant
  product, operating or legal change.

## Privacy requests: intake and data access

See [PRIVACY.md](PRIVACY.md) for the published privacy information. Assess
requests against the records actually held and keep case material private.

1. Accept requests through **support@serakki.dev** or the published postal address;
   route a request received elsewhere to Marek without restarting its receipt
   date. Record receipt, requested action, verified identity, deadline and outcome
   in a private case. A request need not mention GDPR. Respond without undue delay
   and normally within **one calendar month of receipt**. If complexity or number
   of requests justifies up to two further months, explain the extension and
   reasons within the first month. Explain a lawful refusal or limitation and
   available complaint/judicial remedies within that month. The ordinary first
   copy and exercise of rights are free.
2. Confirm identity proportionately before disclosing or deleting data. Prefer
   verification appropriate to the correspondence or record in question. A sender
   address alone can be spoofed. Ask for additional information only
   where needed to resolve reasonable doubt. Do not routinely request an ID,
   birth date, password or sign-in code, or require a licensed product to handle
   the request. Clarify whether the person wants a copy, correction, restriction,
   portability or deletion; do not turn an access request into
   deletion. Preserve an applicable restriction or legal hold while assessing it.
3. Inventory only records relevant to the request. Check support correspondence
   and attachments in Resend, private case material, and relevant operational
   records actually held by Bunny or Marek. Steam purchases and any reports
   submitted directly to Steam have their own record owner. Desktop saves and
   Studio projects live on the player's device. Check any diagnostics or project
   files the player explicitly shared with support.
4. For an access request, supply an intelligible copy and the applicable purposes,
   categories, recipients, retention criteria, sources, safeguards and rights
   information. Assess portability separately. Exclude reusable credentials and
   other people's data and explain necessary redactions.
5. Deliver to the verified recipient through a private channel. Delete temporary
   copies after delivery and retain the minimal case evidence needed for
   accountability.

## Erasure and retained records

Complete any requested access copy before erasure unless the requester specifies
otherwise. Identify the exact records and preserve only what an applicable legal
obligation or claim requires. Record the purpose, access restriction and review
criterion for retained records.

Remove eligible support messages, attachments and working copies. Ask the
relevant provider for assistance where needed and assess recipient notifications
under Article 19. Verify the outcome and explain any remaining records or
provider limitations. Keep a minimal restricted record so a later restore can
reconcile completed erasures before restored records become available.

For records from the retired web product, verify what is actually still held
before taking any provider action. The old operating procedure is available at
[the pre-retirement checkpoint](https://github.com/marek-hanzal/serakki/blob/ancient/serakki-before-cloud-retirement/SECURITY.md).

## Authority

- [Regulation (EU) 2024/2847](https://eur-lex.europa.eu/eli/reg/2024/2847/oj):
  Articles 13, 14, 69 and 71; Annex I, Part II.
- [Commission reporting overview](https://digital-strategy.ec.europa.eu/en/policies/cra-reporting).
- [Commission guidance of 27 July 2026](https://digital-strategy.ec.europa.eu/en/library/commission-publishes-new-guidance-support-timely-cyber-resilience-act-implementation):
  section 9.1, including awareness and reporting after support ends.
- [ENISA SRP FAQ](https://www.enisa.europa.eu/topics/product-security/vulnerability-services/eu-incident-response-and-cyber-crisis-management/single-reporting-platform-srp/frequently-asked-questions):
  deadlines, EU Login, registration and notification workflow.
- [GDPR](https://eur-lex.europa.eu/eli/reg/2016/679): Articles 5, 12, 15–20,
  28, 32–34; rights, provider assistance, security and breach handling.
- [EDPB: personal-data breaches](https://www.edpb.europa.eu/sme/assess-the-risks/data-breaches_en)
  and [individuals' rights](https://www.edpb.europa.eu/sme/be-compliant/respect-individuals-rights_en).
- [ÚOOÚ: breach reporting](https://uoou.gov.cz/profesional/poruseni-zabezpeceni-osobnich-udaju).
