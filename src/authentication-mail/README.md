# Serakki account mail

<!-- @PLAYTEST Review the playtest greeting and new-account agreement attachments together at phase exit. -->

[`renderAuthMailFx`](fx/renderAuthMailFx.ts) owns the English subject and runtime
values for the shared verification and sign-in message. The repository-only
[`compileAccountMailTemplatesFx`](../authentication-mail-build/fx/compileAccountMailTemplatesFx.ts)
compiles the local OTP and welcome MJML documents and derives their plain text
during Vite and Vitest configuration. The strict [`AccountMailTemplatesSchema`](schema/AccountMailTemplatesSchema.ts)
admits the compiled output and its immutable runtime constant. Invalid MJML fails
the build; the server never imports the compiler or HTML-to-text conversion.

Eta fills the fixed HTML/text pair at send time through `eta/core`. Two private
instances keep HTML escaping enabled and plain-text escaping disabled without
changing configuration between requests. Their caches contain only the fixed OTP
and welcome templates, never account values or rendered mail. User values are
render data, never template source. Decorative background URLs additionally receive
CSS-specific escaping before raw interpolation.

[`AccountMailTemplateConfig`](constant/AccountMailTemplateConfig.ts) owns curly
`{{` / `}}` delimiters that survive MJML and HTML-to-text compilation, and preserves
whitespace in both formats. The build validates Eta syntax in both outputs. Only
repository-authored templates may contain executable Eta expressions.

MJML minifies HTML during compilation. CSS minification stays disabled because
Eta evaluates the optional artwork's conditional CSS at send time. Plain text is
derived from the same minified HTML, before Eta fills either format.

[`createAuthMailFx`](fx/createAuthMailFx.ts) admits the native Better Auth code and
recipient. [`sendMailFx`](fx/sendMailFx.ts) owns the cancellable Resend boundary;
[`AuthMail`](service/AuthMail.ts) carries no account or delivery state. Auth renders
and acquires one delivery identity once, then retries only provider HTTP 429 and
503, with at most three attempts inside one four-second overall budget. The 250ms
and 500ms backoffs honor a larger valid `Retry-After` (delay-seconds or HTTP date).
Missing or malformed headers use that backoff; a cooldown outside the remaining
budget fails immediately without retrying early. Every attempt retains the exact
message, code and `auth/<delivery UUID>` key. Cancellation retires both waits and
active transport. Provider retries neither create another Auth request/code nor
consume the five-per-fifteen-minute email admission again. A later send gets a
fresh identity even if the same digits recur; only retries share a provider key.
Exhausted, permanent and other technical failures reach the account page as
unavailable. Unknown login emails enter registration with their email prefilled,
without a send or code-entry navigation; completed registration accounts retain
their distinct `exists` outcome.

## Design and delivery rules

- Focus on what the player receives and can do, addressing one player directly.
  Avoid author-gives framing and corporate `we`, `our` or `us`. Languages with a
  formality distinction use the informal singular. Keep sentences concrete and
  direct, with warmth rather than promotional filler. The template is English.
- One message has one purpose: registration verifies the email; login signs in.
  Keep all six digits, including leading zeros, in HTML and plain text. State the
  15-minute lifetime and single use. The code authenticates the browser where the
  player enters it; the mail can be read on any device.
- Use the public site's plum canvas, paper card, pink emphasis and text wordmark.
  Email HTML contains resolved hex colors from the
  [brand palette](../serakki-brand/style/tokens.css), MJML components and explicit
  pixel dimensions compiled to email markup and inline styles. Templates are
  repository build inputs, not browser UI. They import no stylesheet or web font.
- Keep one fluid column with a 560px paper card inside MJML's padded canvas. Phone
  clients use the same column. Check rendered desktop and narrow layouts with
  leading-zero codes. The complete copyable code remains the visual priority.
- Welcome's Hub action uses the landing's pink fill, dark bold label, asymmetric
  corners and solid raised bottom edge, resolved into inline email styles.
- The website's Portal decorates the message behind its heading and paper card.
  A dark gradient protects the heading; the card remains opaque. The image owns
  no dimensions, padding or content: absent, blocked or unsupported imagery leaves
  the same complete layout. Keep it a CSS background without essential content.
- [`AuthMailArtwork`](constant/AuthMailArtwork.ts) owns the authored role, asset
  path and output size. Website preparation publishes its transparent PNG from
  Serakki Web. The transport resolves the URL against `SERAKKI_ASSET_ORIGIN`;
  local callers without a separate asset host use their Auth origin. This URL is
  common to all accounts and contains no email, token or tracking parameters.
- [`infra/app/mail.tf`](../../infra/app/mail.tf) disables open and click tracking.
  Provider acceptance is not inbox delivery; validate mail-client rendering
  separately from local browser previews.

Use the maintained [`mjml` package](https://mjml.io/documentation/) for build-time
compilation and [`eta`](https://eta.js.org/docs/4.x.x/api/overview) for runtime
values. Vite's ordinary `define` supplies the compiled template; no generated file
or compiler plugin is required. Native MJML validation is strict and includes are
disabled. Plain text excludes decorative imagery and preview content.

## Registration completion

[`completeHostedRegistrationFx`](../registration/fx/completeHostedRegistrationFx.ts)
settles Terms, the default role and Stripe Customer binding, then invokes
[`createWelcomeMailFx`](fx/createWelcomeMailFx.ts) once for a newly completed
registration. A completed revisit and ordinary login send no welcome. Delivery is
best effort after account settlement: a mail outage leaves the account usable.
There is no follow-up queue or delivery record.

The welcome confirms registration, introduces discovery and the games/tools
available in Serakki Hub, and links to the Hub. It stays useful when Mini has
already been claimed: no claim prompt, purchase offer or obsolete download links.
[`LegalMailAttachments`](constant/LegalMailAttachments.ts) imports canonical current
`EULA.md`, `TERMS.md`, `PRIVACY.md` and `PLAYTEST.md` directly from repository files
and sends their exact UTF-8 bytes as attached Markdown files. The recipient can
keep the message and files unchanged. No manually copied legal text, database
snapshot, document-version check or extra acceptance cookie is introduced.

Welcome renders once and shares the bounded Resend retry policy with OTP.
Retries retain the same complete message and opaque `welcome/<account hash>`
idempotency key. Provider acceptance does not prove inbox delivery. Terms
acceptance continues to retain only the account and its first verified settlement
time. Exhausted delivery is logged without exposing recipient or provider detail;
a completed revisit does not resend it.
