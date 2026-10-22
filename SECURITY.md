# Desktop security response

Internal operating procedure, dated 2026-10-22. **Marek Hanzal** owns intake,
assessment, reporting, user communication and the decision to publish a fix.
Engineering and security review provide technical evidence; they do not take over
that responsibility.

This procedure covers official desktop Mini and Serakki distributions, including
Studio, the packaged CLI, project MCP and bundled dependencies. It does not yet
define the hosted-service response procedure. An incident crossing that boundary
still needs assessment of the affected service and any separate legal duties.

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
3. Establish whether a shipped product contains an actively exploited
   vulnerability, or a severe incident affects its security. An ordinary bug or
   advisory match is not automatically a reportable event. For component reports,
   check the shipped version, reachability and evidence of exploitation in the
   product: exploitation elsewhere in an upstream component does not by itself
   establish that Serakki has a reportable event. Apply paragraph 218 of the
   Commission guidance rather than assuming every upstream advisory needs filing.
4. Record the awareness time and reasoned classification. Awareness arises when
   the prompt initial assessment establishes a reasonable degree of certainty
   that the reporting conditions are met, not when a formal investigation closes.
   If unsure about the threshold, obtain timely technical/legal input without
   silently allowing a deadline to expire or waiting for a patch.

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
Select a channel that reaches affected desktop users, including those who no
longer have a hosted account; do not assume a cloud-account notice reaches them.

## Correction and closure

- Determine the applicable security-update obligations and product/version scope.
  Assess actual exposure and choose an effective correction or mitigation; a newer
  dependency version alone is not proof that a shipped product needs a patch.
- Bind the correction to exact source, dependency and package versions. Follow
  [TESTING.md](TESTING.md) and [DEVELOPMENT.md](DEVELOPMENT.md) for focused evidence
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

## Authority

- [Regulation (EU) 2024/2847](https://eur-lex.europa.eu/eli/reg/2024/2847/oj):
  Articles 13, 14, 69 and 71; Annex I, Part II.
- [Commission reporting overview](https://digital-strategy.ec.europa.eu/en/policies/cra-reporting).
- [Commission guidance of 27 July 2026](https://digital-strategy.ec.europa.eu/en/library/commission-publishes-new-guidance-support-timely-cyber-resilience-act-implementation):
  section 9.1, including awareness and reporting after support ends.
- [ENISA SRP FAQ](https://www.enisa.europa.eu/topics/product-security/vulnerability-services/eu-incident-response-and-cyber-crisis-management/single-reporting-platform-srp/frequently-asked-questions):
  deadlines, EU Login, registration and notification workflow.
