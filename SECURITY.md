# Security response and privacy operations

Internal operating procedure, dated 2026-10-22. **Marek Hanzal** owns intake,
assessment, reporting, user communication and the decision to publish a fix.
Engineering and security review provide technical evidence; they do not take over
that responsibility.

This procedure covers official desktop Mini and Serakki distributions, including
Studio, the packaged CLI, project MCP and bundled dependencies, and hosted Hub,
Game, Studio, accounts and their supporting providers. Marek also handles privacy
requests using the manual procedure below. Engineering supplies the exact current
account, storage, deployment and provider evidence before an operation.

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

## Hosted incidents

1. Record the actual environment, Neon project/branch/deployment, Bunny zone and
   affected account IDs. Confirm them against deployed configuration and provider
   records; a workspace label alone is insufficient. Keep production separate
   from a development investigation. Record what was observed, what is uncertain,
   affected data and accounts, the timeline and the containment decision.
2. Stop the affected access or operation. For an account, apply its native Auth
   ban and revoke all its sessions; check that new protected requests and grant
   issuance fail. Existing S3 and CDN grants remain usable until their own
   expiry. The ordinary account-closure wait below is not emergency containment:
   if exposure is continuing, assess provider-side restriction, affected-key
   rotation or temporary service suspension, including impact on other accounts.
   Preserve necessary evidence before destructive cleanup. Do not copy provider
   secrets, active links or unrelated user content into an issue or public log.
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
   affected boundary. Coordinate necessary action with Neon, Bunny, Resend or
   Stripe through their authenticated support channels. Record follow-up actions
   and close the case only after required notifications and verification.

GDPR and CRA have separate scope, thresholds, clocks and recipients. A hosted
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
Select a channel that reaches affected desktop users, including those who no
longer have a hosted account; do not assume a cloud-account notice reaches them.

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

These steps implement [PRIVACY.md](PRIVACY.md), sections 13–14, and
[TERMS.md](TERMS.md), section 10. They are internal operations, not a new public
export feature or a promise of playtest migration, recovery or compatibility.

1. Accept requests through **support@serakki.dev** or the published postal address;
   route a request received elsewhere to Marek without restarting its receipt
   date. Record receipt, requested action, account identity, deadline and outcome
   in a private case. A request need not mention GDPR. Respond without undue delay
   and normally within **one calendar month of receipt**. If complexity or number
   of requests justifies up to two further months, explain the extension and
   reasons within the first month. Explain a lawful refusal or limitation and
   available complaint/judicial remedies within that month. The ordinary first
   copy and exercise of rights are free.
2. Confirm identity proportionately before disclosing or deleting data. Prefer
   verification using the existing account and control of its registered email;
   a sender address alone can be spoofed. Ask for additional information only
   where needed to resolve reasonable doubt. Do not routinely request an ID,
   birth date, password or sign-in code, or require a licensed product to handle
   the request. Clarify whether the person wants a copy, correction, restriction,
   portability, deletion or account closure; do not turn an access request into
   deletion. Preserve an applicable restriction or legal hold while assessing it.
3. Establish the actual environment and exact account UUID. Before any deletion,
   save its verified email, Stripe Customer ID and necessary provider/case links
   privately. Recheck the deployed schema and the following current data owners:

   | Owner | Request scope |
   | --- | --- |
   | Neon `auth.user`, `auth.account`, `auth.session` | Account/provider linkage and session metadata. |
   | Neon `user_terms`, `stripe`, `product`, `entitlement`, `user_download`, `user_notice`, `mail_subscription`, `rate_limit` | Accepted-terms time, current Customer/product/feature bindings, first download requests, original paid document identifiers/hashes and first notice-display time, optional subscriptions and account request budget. |
   | Neon `auth.verification`, `auth.rate` | Email-keyed OTP records and `auth/mail/` plus SHA-256 of the normalized email. These have no account foreign key. Do not include shared unrelated budgets. |
   | Bunny private user zone | Every object beneath the exact `<account-uuid>/` prefix: saves, preferences, Studio projects, Notes, resources and unreferenced leftovers. |
   | Bunny private contract records | Exact `contracts/<account-uuid>/` prefix: Checkout drafts and original purchase confirmations. This is separate from writable user files and remains accessible to the owner without a game licence. |
   | Stripe | The exact linked Customer and relevant purchase/transaction records, if any. |
   | Resend and support records | Relevant sent/received account and support messages, attachments, delivery information and any case material still held by Marek. |
   | Operational providers | Relevant identifiable request/security records actually held or available; obtain provider assistance where necessary. Do not invent records or match unrelated people merely by a shared IP. |

4. For an access request, collect only that person's records. Supply an
   intelligible copy, including relevant session metadata, and the applicable
   purposes, categories, actual recipients, retention criteria, sources,
   safeguards and rights information. Use the current Privacy Policy as the
   starting explanation and add the facts specific to the request. Assess
   portability under its own conditions and provide a commonly used,
   machine-readable format where required. Address any applicable content
   retrieval rights separately from GDPR personal-data access.
5. Export account records as readable JSON/CSV and requested hosted files with
   their original paths/bytes and an inventory. List the entire exact Bunny
   prefix with pagination; a project's manifest omits orphaned files and other
   namespaces. Distinguish Bunny's directory entries from downloadable files.
   Include the separately stored `contracts/<account-uuid>/` records when relevant.
   Supply the original `contract.html`, not regenerated current terms. If account
   access is banned, closed or otherwise unavailable, verify the requester and
   provide the existing copy through the same private support channel. A game
   licence is not required. Do not send another person's order or reusable token.
   Exclude reusable credentials, OTP values, secrets and other people's data,
   while supplying intelligible metadata and explaining necessary
   redactions. Check that the archive contains no unrelated account, active
   session token, signed access URL or infrastructure credential.
6. Deliver only to the verified recipient through an appropriate private channel,
   with expiring access where a download link is used. Confirm receipt or record
   the delivery outcome. Delete temporary export copies and scratch credentials
   after their purpose ends. Keep only the minimal case evidence needed to
   demonstrate handling, with its purpose and deletion/review criterion.

## Account closure and erasure

1. Explain that closure ends hosted access and account-linked downloads. If the
   person wants a lawfully available desktop copy or other retrievable content,
   arrange that before closure where appropriate. Do not make exercise of the
   erasure right conditional on downloading anything or waive an independent
   desktop license. If both access and erasure were requested, complete the copy
   before destroying it, unless the person clearly requests otherwise.
2. Decide whether any narrowly identified data must remain for a legal obligation
   or claim. Record the data, reason, access restriction and retention/review
   criterion; do not retain the whole account as a precaution. Preserve necessary
   evidence outside the operational rows before their cascade deletion. Refer
   real purchase/refund disputes for their own assessment; deleting a Customer
   or account must not silently cancel an unrelated lawful entitlement or remedy.
3. In the verified database, ban the exact account with no scheduled ban expiry
   and revoke **all** its sessions. Verify that protected requests and new file
   grants are refused. Account-scoped admission checks the live ban; clearing a
   browser cookie alone is insufficient. Keep the account blocked until cleanup
   is complete. Do not rotate a shared storage key just to close one account.
4. Let already admitted signing work and in-flight transfers settle, then record
   the grant-issuance cutoff. Existing S3 operations and CDN reads currently last
   at most **one hour**; other operations have shorter lifetimes. Wait out the
   longest possibly issued lifetime from that cutoff, plus any transfer still
   settling, before final storage cleanup. Expiry does not abort an upload
   already in progress. A shorter wait is justified only by evidence of every
   issued capability for a controlled fixture, not by guessing what a real user
   clicked. Recheck these limits against
   [the file signer](src/user-data/fx/createUserDataFileSignerFx.ts) and
   [the CDN grant issuer](src/resource-delivery/fx/issueBunnyDirectoryAccessFx.ts)
   before using them.
5. List and delete all objects under the exact UUID plus trailing slash in the
   verified private Bunny zone, including orphaned media and all listing pages.
   Never delete a whole zone, an email-derived prefix or a distribution channel.
   Remove empty directory entries and the account directory as well; Bunny
   listings can include these alongside files. Re-list to zero after transfers
   settle and verify a known former file is no longer retrievable through the
   affected delivery paths. Retry and record
   failures; do not declare completion while uploads can recreate objects.
   Separately review `contracts/<account-uuid>/`: return any requested original
   confirmations before closure, remove abandoned drafts when no longer needed,
   and retain only precisely identified contract records still required for an
   applicable legal obligation or claim. Record the purpose and review/deletion
   criterion under step 2. Otherwise erase that exact prefix and verify absence.
   Ordinary project/save deletion must not remove these contractual records.
6. Review the recorded Stripe Customer in the correct account/mode. When it is no
   longer needed, delete that exact Customer and verify `deleted: true`.
   Stripe retains a retrievable deleted-Customer identity/history; this is not
   proof that all payment, accounting or provider records were erased. Do not
   delete shared Products, Prices or a sandbox. For retained transactions or
   insufficient provider controls, resolve the necessary provider/privacy action
   and explain the actual retention rather than promising complete erasure.
7. Delete the exact `auth.user` UUID after confirming its recorded identity and
   any required retained evidence. Current foreign keys cascade to
   `auth.account`, `auth.session`, `user_terms`, `stripe`, `product`,
   `entitlement`, `user_download`, `user_notice`, `mail_subscription` and `rate_limit`.
   **Verify zero matching rows**; the schema is the authority, not this list.
   Separately remove applicable email-keyed OTP verification and mail-budget
   rows, using exact identifiers from the current Auth implementation. Do not
   clear shared `auth.rate` entries. Coordinate the final OTP cleanup with Auth's
   per-email transaction lock if concurrent sign-in is possible:
   `pg_advisory_xact_lock(hashtextextended('serakki/auth/otp/' || lower(email), 0))`
   in the same transaction as the final account/OTP cleanup, with the verified
   email supplied as a parameter. Check
   [the Auth owner](src/authentication/fx/createHostedAuthFx.ts) for current
   identifiers and lock ownership. A later fresh
   registration has a new identity and must not be deleted by a repeated
   email-based cleanup.
8. Remove unnecessary associated support messages, attachments and local working
   copies; arrange provider assistance for data processed for Serakki that cannot
   be handled directly. Notify recipients of erasure/restriction where Article 19
   requires it, recording any applicable exception. Distinguish processing by
   Serakki's providers from a store/provider's independently retained records.
9. Confirm the old account cannot obtain new protected grants, its sessions and
   related rows are gone and its exact live storage prefix stays empty. Record
   any failure, remaining lawful data, provider action or backup limitation.
   Tell the requester what was completed and what remains, with reason and
   retention criterion. Do not say all provider backups were immediately erased.
   Keep a minimal restricted deletion record so a later restore repeats completed
   erasures **before** restored data or access is made available. Reconcile
   provider backup lifecycles with the case; a configured Neon restore window is
   not a universal provider-erasure deadline.

For development verification, use disposable identities and small synthetic
objects in the actual development resources. Record targets and before/after
evidence under private `.out/` files, preserve unrelated accounts/prefixes, and
remove the export, test data and temporary capabilities afterwards. Generated
evidence is not committed. No production reset or real-user notification is part
of that rehearsal.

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
- [Stripe: Customer deletion](https://docs.stripe.com/api/customers/delete):
  irreversible deletion, subscription effects and retained deleted-Customer history.
