# Serakki My

My owns public account entry pages and the player dashboard/launcher. The public
registration route at `/register/` has independent
desktop/mobile compositions in `src/registration/ui`, selected at 1280px. Its
form and visual tokens are shared; the illustrated composition and styles are
owned separately by `DesktopRegistration` and `MobileRegistration`. Only the
matching composition mounts, and crossing the boundary starts a fresh form.
This explicit mobile surface does not change the existing desktop product layout.

Registration uses an email magic link with native validation, server-required
Terms/EULA acceptance and a separate Privacy link. My and API compile the Terms
version from canonical `TERMS.md`; the version is shown beside the agreement link.
The form posts to
`/api/registration` on the configured API origin. Managed Better Auth renders and
sends the email through the Terraform-configured Resend SMTP provider; it owns
the token, expiry, verified email and account creation. Sending the email shows
only an inbox prompt, never a claim that the account already exists.
The API callback uses the official Neon server toolkit to exchange the verifier
and set Secure/HttpOnly, SameSite=Lax host-only cookies on the API host. Its fixed
redirect returns to `/register/?complete=1`, where a credentialed POST to
`/api/registration/complete` revalidates the live session and idempotently assigns
the explicit application role `user`. Only that successful write shows the
completed account and an entry link to My. Failed completion can be retried
without another email; expired/invalid sessions return to the email form.
The successful email request sets a signed, 30-minute HttpOnly acceptance receipt
bound to that email, version and server-recorded acceptance time. Completion
validates it against the verified email and atomically writes `user_terms` with
the role. Retry preserves the first acceptance time for that account/version.
The link must be completed in the browser where registration started; missing or
expired receipt returns to the email form. A stale form version must be reloaded
and explicitly accepted; the server does not silently upgrade an agreement.
Pending sends are exclusive and detached forms discard late responses.
The page acquires no application runtime, catalog or game persistence.
The public `/login/` document reuses this illustrated composition with an email-only
form. It sends an existing account a native magic link, then returns to the exact
configured product URL, including typed route and search; unknown email receives the same inbox prompt.
`src/authentication` gates desktop My, Game and Studio before product acquisition.
Credentialed API requests redirect expired/revoked sessions to Login, and restored
or refocused documents recheck without polling. A changed account retires the old
request capability and reloads the current document to admit the new identity.
My provides explicit sign-out.
User isolation and license/role enforcement remain future work.
Legal links open the canonical public documents without replacing entered form data.

TanStack Start owns one document, React root and typed browser-history route tree.
`src/@routes` composes `/login/`, `/register/`, Profile at `/`, `/games/` and
`/catalog/`; `src/router.tsx` requires trailing slashes. All five finite documents
are prerendered. Dashboard HTML contains only the public computer-required notice;
session admission and dashboard modules run only on the client. Start also emits
`/_shell.html` for the frontend storage zone's declared SPA fallback. Existing
documents and resources win before fallback, and absent assets remain 404.
Account search decoding belongs to the route schemas; forms receive explicit
inputs and never inspect browser URLs. Initial hydration preserves the neutral
prerendered form, then the keyed form consumes the browser's search, including
registration completion. Route-owned styles import the canonical
[`Serakki brand tokens`](../../src/serakki-brand/style/tokens.css), also used by the
public landing. `build/plugin/registrationArtworkPlugin.ts` selects four existing
AVIFs directly from the Serakki Web Build by resource UID and lets Vite bundle their exact bytes under My.
There is no copied artwork source, second image conversion pipeline, site runtime
import or runtime dependency on the landing/Pack host. `argc web-target-build`
prepares the current artwork before building My. The Start composition is
typechecked together. `argc web-target-preview my` serves `/register/` at
`http://127.0.0.1:4174/register/`.
`tsconfig.test.json` checks My and its form/routing suites in a separate program,
so Start's target-specific Router registration cannot collide with the native
application's route types.

[`HostedAccountRouteDefinitions`](../../src/account-navigation/config/HostedAccountRouteDefinitions.ts)
owns the inert Login/Register options reused by My's actual file routes. Login and
Registration search schemas remain with their root authentication/registration
owners. The lightweight [`HostedAccountRouter`](../../src/account-navigation/config/HostedAccountRouter.ts)
constructs the same account URLs for product hosts and API callbacks without
importing any My view or application runtime. `new URL` only binds its relative
framework href to the configured account origin.

My is the player's account dashboard. Desktop composition reuses the Editor's
[`WorkspaceNavigation`](../../src/ui/ui/WorkspaceNavigation.tsx), page headers and
content primitives. The left rail opens Profile first, then My Games and Game
catalog; Sign out stays at the bottom. Typed Router links preserve the same admitted
account while navigating the normal `/`, `/games/` and `/catalog/` URLs.
Profile displays the exact verified `BrowserAuth.user` email and player ID.
My Games remains prepared for future account grants and claims. The catalog uses
Editor section tabs **Premium / Free / Community** and the same artwork-card
presentation, with no search or fake play action. Each configured source is read
through the authenticated API. Channel grouping comes only from returned metadata,
never URL spelling or array position. Partial source failures retain available
cards and can be retried; refresh and unmount cancel earlier reads and discard late
responses. Cards retain their source URL and exact project identity.
[`pack-catalog`](../../src/pack-catalog/README.md) owns live storage discovery;
there is no generated list of games, SQL catalog copy or index synchronization.
The same refresh generation separately reads the current account's `/api/licenses`.
Official cards match exact project IDs to license codes and show licensed, scheduled,
expired or missing assignment states; failed reads remain visibly unavailable.
Every non-null `from` is shown. A non-null `to` appears only while it is still in
the future and no more than 72 hours away. Browser-local date/time presentation
updates each minute without polling the API; refresh reloads the authoritative grants.
Community cards require no license. This is presentation only: license admission,
opening/claiming games and Premium tokens remain subsequent work.

[`MyDocument`](src/launcher/ui/MyDocument.tsx) uses the same shared 1280px
[`viewport boundary`](../../src/ui/ui/useDesktopViewport.ts) as the landing and
account-entry compositions. Below it, an independent public notice asks the
visitor to use a computer, with no login request or hidden dashboard. Crossing
into desktop starts canonical session admission; crossing back interrupts pending
admission and closes the desktop view's Scope. Returning to desktop acquires a
fresh verified identity and preserves the current Router location. Authentication
owns a child Scope of the desktop subtree; capabilities never enter serialized route
data. The dashboard and child view modules load only after admission. Document discard
closes the single Start root; bfcache preserves the live admitted view. No gameplay/authoring
runtime or backend layer is acquired by these account pages.

`VITE_SERAKKI_API_URL` selects the finite API base ending in `/api`;
`VITE_SERAKKI_MY_URL` owns account redirects. Repository commands provide dev,
prod and local values. `VITE_SERAKKI_CATALOG_URLS` supplies a JSON array of CDN roots;
the matching API holds their private read-only storage bindings. Run `argc web-target-build local my` for build/typecheck,
or `argc web-target-preview my` for current-source preview on port 4174.
The hosted backend still shares projects/saves among authenticated accounts;
this UI does not introduce entitlement enforcement or workspace tenancy.

See [`../README.md`](../README.md) for dependency direction and release commands.
