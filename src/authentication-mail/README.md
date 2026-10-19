# Serakki account mail

[`renderAuthMailFx`](fx/renderAuthMailFx.ts) and
[`renderWelcomeMailFx`](fx/renderWelcomeMailFx.ts) own their English subjects and
runtime values. The repository-only
[`compileAccountMailTemplatesFx`](../authentication-mail-build/fx/compileAccountMailTemplatesFx.ts)
compiles two local MJML documents and derives their plain text during Vite and
Vitest configuration. The same strict
[`AccountMailTemplatesSchema`](schema/AccountMailTemplatesSchema.ts) admits the
compiled output and its immutable runtime constant. Invalid MJML fails the build;
the server never imports the compiler or HTML-to-text conversion.

Eta fills these four fixed HTML/text templates at send time through its `eta/core`
entrypoint. Two private instances keep HTML escaping enabled and plain-text
escaping disabled without changing configuration between requests. Their caches
contain only the two fixed message names, never account values or rendered mail.
User values are render data, never template source. Decorative background URLs
additionally receive CSS-specific escaping before raw interpolation.

[`AccountMailTemplateConfig`](constant/AccountMailTemplateConfig.ts) owns curly
`{{` / `}}` delimiters that survive MJML and HTML-to-text compilation, and preserves
whitespace in both formats. The build validates Eta syntax in both compiled outputs.
Only repository-authored templates may contain executable Eta expressions.

MJML minifies HTML during compilation. CSS minification stays disabled because
Eta evaluates the optional artwork's conditional CSS at send time. Plain text is
derived from the same minified HTML, before Eta fills either format.

[`createAuthMailFx`](fx/createAuthMailFx.ts) admits the native Better Auth code and
recipient. [`createWelcomeMailFx`](fx/createWelcomeMailFx.ts) owns the account key
and bounded retries. Both call [`sendMailFx`](fx/sendMailFx.ts), the cancellable
Resend boundary. [`AuthMail`](service/AuthMail.ts) and
[`WelcomeMail`](service/WelcomeMail.ts) carry no account or delivery state.
Presentation changes do not grant licenses or alter token admission.

Auth renders and acquires one delivery identity once, then retries only provider HTTP 429 and 503, with at
most three attempts inside the same four-second overall budget. The 250ms and
500ms backoffs honor a larger valid `Retry-After` (delay-seconds or HTTP date).
Missing or malformed headers use that backoff; a cooldown outside the remaining
budget fails immediately without retrying early. Every attempt retains the exact
message, code and `auth/<delivery UUID>` key. Cancellation retires
both waits and active transport. Provider retries neither create another Auth
request/code nor consume the five-per-fifteen-minute email admission again.
A later send gets a fresh identity even if the same digits recur; only retries
share a provider key. Exhausted, permanent and other technical failures reach the account page as
unavailable. Unknown login emails enter registration with their email prefilled,
without a send or code-entry navigation; completed registration accounts retain their distinct `exists` outcome.

## Design and delivery rules

- Write as Marek speaking directly to one player. Use first-person singular for
  author actions (`I`, `I'm`, `I've`), never a corporate `we`, `our` or `us`.
  Address the player informally; languages with a formality distinction use the
  informal singular. Keep sentences concrete and direct, with personal warmth
  rather than promotional filler. Current templates remain in English.
- Lead with interactive discovery. Mini has a compact world and its own lore;
  describe curiosity, interaction and its story. Merge and crafting describe
  specific mechanics, never the game's headline genre.
- Give each welcome section one job: personal greeting, the free Mini gift,
  a playful claim invitation, offline downloads, then an optional premium teaser
  and attached documents. Do not repeat the same invitation to start, combine or
  discover in the greeting, heading and description.
- The claim teaser sells curiosity and free Mini. Hub names the destination;
  account, catalog and license administration do not belong in this invitation.
- Keep the full-game teaser introductory and evergreen: mention optional premium
  content, Serakki and Studio without prices, purchase prompts, development status
  or release dates. Offers and purchases belong in the account; the linked product
  page owns current release information.
- Use the public site's plum canvas, paper card, pink action and text wordmark.
  Email HTML contains resolved hex colors from the [brand palette](../serakki-brand/style/tokens.css),
  MJML components and explicit pixel dimensions compiled to email markup and inline
  styles. MJML owns the table layout and Outlook button handling. Templates are
  repository build inputs, not browser `ui/`. They import no browser UI, stylesheet
  or web font. Rounded corners are decorative.
- Keep a single fluid column with a 560px paper card inside MJML's padded canvas.
  Phone clients use the same column without a separate composition. Check the
  rendered desktop and narrow layouts with leading-zero codes and real product URLs.
- One message has one purpose and one primary action. Registration confirms the
  email; login signs in; welcome offers free Mini. The shared OTP mail keeps a complete,
  copyable code and an expiry in its preview. All messages retain plain text.
- The welcome action uses a decorative gift emoji beside the complete
  `Claim Serakki Mini` label. It requires no downloaded icon; the client owns its
  appearance. The action currently links to the Hub catalog; claim routing is deferred.
- Escape interpolated HTML. Keep all six code digits, including leading zeros,
  in HTML and plain text. State its 15-minute lifetime and single use. The code
  authenticates the browser where the player enters it; the mail can be read on any device.
- The website's Portal decorates OTP mail; the Base Camp gives welcome its own
  composition behind the heading and paper card. A dark
  gradient protects the heading; the card remains opaque. The image owns no
  dimensions, padding or content: absent, blocked or unsupported imagery leaves
  the same complete layout, without a placeholder. Keep it a CSS background,
  with no attachment or essential information. The centered action remains the
  visual priority; safety belongs beside its instructions, with one compact
  recipient/author line in the footer. Preserve full HTML and plain-text content;
  decorative rendering needs no client-specific compatibility machinery.
- [`AuthMailArtwork`](constant/AuthMailArtwork.ts) and
  [`WelcomeMailArtwork`](constant/WelcomeMailArtwork.ts) own their asset paths,
  authored roles and output sizes. Website preparation publishes transparent PNGs
  from the existing validated Artwork; the transport resolves its absolute URL
  against `SERAKKI_ASSET_ORIGIN`, where Terraform publishes PNG media. Local
  callers without a separate asset host use their Auth origin. The image URL is
  common to all accounts and contains no email, token or tracking parameters.
- [`infra/app/mail.tf`](../../infra/app/mail.tf) disables open and click tracking.
  Retain the cancellable four-second send budget, opaque per-delivery idempotency key and
  existing email request limit. A provider acceptance is not inbox delivery.
  Validate client rendering separately from local browser previews.

Use the maintained [`mjml` package](https://mjml.io/documentation/) for build-time
compilation and [`eta`](https://eta.js.org/docs/4.x.x/api/overview) for runtime values.
Vite's ordinary `define` supplies the compiled templates; no generated file or
compiler plugin is required. Native MJML validation is strict and includes are
disabled. Plain text excludes decorative imagery and preview content while keeping
complete action URLs. Resend documents
[tracking considerations for transactional mail](https://resend.com/blog/top-10-email-deliverability-tips).

## Registration follow-up policy

[`completeHostedRegistrationFx`](../registration/fx/completeHostedRegistrationFx.ts)
sends one combined welcome and legal-copy message after successful Terms, default
role and Stripe customer settlement. A normal signup
therefore receives two messages: confirmation, then welcome with documents.
Ordinary logins receive only their requested code. Do not add a separate
welcome series, one email per document, or automatic reminder messages.

The welcome introduces free Mini, the Hub catalog and independent offline downloads.
[`WelcomeMailLinks`](constant/WelcomeMailLinks.ts) owns the catalog and full-game
destinations; download URLs reuse the website's current platform configuration.
Individual Serapacks retain their own licenses. The full Serakki world requires a
separate paid license; Studio is included with the
desktop game, while Cloud Studio has its own license. Mail copy uses Studio as the
product name. Catalog navigation itself grants no license;
online acquisition still awaits Stripe integration. Ground copy in current product
behavior and [`TERMS.md`](../../TERMS.md).

[`LegalMailAttachments`](constant/LegalMailAttachments.ts) imports the canonical
[`EULA.md`](../../EULA.md), [`TERMS.md`](../../TERMS.md) and
[`PRIVACY.md`](../../PRIVACY.md) directly as raw text and encodes their exact bytes
for Resend. The same build publishes these unchanged files on the website. Document
versions remain presentation metadata; registration keeps the first verified Welcome settlement
time. Do not introduce document snapshots, copied bodies in the database,
historical versions or extra acceptance claims.

Welcome renders once, then makes at most three one-second transport attempts with
250ms and 500ms backoffs, inside a four-second overall budget. Network/lost-response
failures, HTTP 429, 5xx and Resend's concurrent-idempotent-request 409 are transient;
configuration, authorization and changed-payload conflicts are not retried.
Every attempt retains the same content, attachments and `welcome/<sha256 user ID>`
key. Resend retains [idempotency keys for 24 hours](https://resend.com/docs/dashboard/emails/idempotency-keys).
Completed accounts skip welcome delivery on every Welcome revisit. Concurrent
first completions retain the same provider key. Ordinary login has no welcome hook.

Delivery is best effort in the completion request, with no database delivery record,
queue or background worker. Exhausted mail failure is logged without recipient or
provider details and does not fail account completion. Request cancellation also
cancels mail transport. There is no automatic catch-up after that request ends;
provider acceptance is not proof of inbox delivery.
