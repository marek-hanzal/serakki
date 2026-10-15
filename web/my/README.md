# Serakki My

My owns public account entry pages and the player dashboard/launcher. The public
registration document at `/register/` has its own browser entry and independent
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
configured product root/query/hash; unknown email receives the same inbox prompt.
`src/authentication` gates the launcher, Game and Studio before runtime acquisition.
Credentialed API requests redirect expired/revoked sessions to Login, and restored
or refocused documents recheck without polling. My provides explicit sign-out.
User isolation and license/role enforcement remain future work.
Legal links open the canonical public documents without replacing entered form data.

`register/index.html` and `login/index.html` are separate Vite inputs, so direct entry and reload work
without a CDN SPA fallback. Its styles import the canonical
[`Serakki brand tokens`](../../src/serakki-brand/style/tokens.css), also used by the
public landing. `build/plugin/registrationArtworkPlugin.ts` selects four existing
prepared AVIFs from Serakki Web and lets Vite bundle their exact bytes under My.
There is no copied artwork source, second image conversion pipeline, site runtime
import or runtime dependency on the landing/Pack host. `argc web-target-build`
prepares the current artwork before building My. All three document entries are
typechecked together. `argc web-target-preview my` serves `/register/` at
`http://127.0.0.1:4174/register/`.

My is the browser launcher: the native main menu, published-game catalog, and
Editor-project catalog. Its desktop layout composes the canonical
[`MainMenu`](../../src/launcher/ui/MainMenu.tsx),
[`LauncherPageLayout`](../../src/launcher/ui/LauncherPageLayout.tsx),
[`YourGamesList`](../../src/game-selector/ui/YourGamesList.tsx), and project-create
dialog. [`src/launcher/ui/main.tsx`](src/launcher/ui/main.tsx) owns one document
runtime and the canonical Atom registry. It mounts neither Game nor Editor.

[`MyBackendLayer`](src/launcher/layer/MyBackendLayer.ts) selects the existing finite
HTTP GameDirectoryStorage, GameSaveStorage, and ProjectRepository capabilities.
Game and project reads settle independently. Refresh is explicit; there is no
SSE or polling. The hosted API's client open/close acknowledgements do not claim
or release another document's authority.

Continue requires the default game's saved current slot. New Game retains the
shared confirmation when a save exists. Game links use `/?packageId=<id>` and
explicit reset uses `&newGame=true`; Studio links use `/?projectId=<id>`. Both query
identities use the canonical `encodeRouteIdFn` before URLSearchParams so reserved
and lone-surrogate IDs round-trip through the target's `decodeRouteIdFn`. A project
is created only by submitting the shared dialog, through `createFreshProjectFx`;
navigation follows the returned repository identity. Opening My never clears a
save or creates a project. An unmounted My cannot redirect after late creation.
The default game's Hero uses a resource grant held until document disposal;
the bundled launcher Hero remains available if the catalog/media cannot load.

`VITE_SERAKKI_API_URL` selects the finite API base ending in `/api`;
`VITE_SERAKKI_GAME_URL` and `VITE_SERAKKI_STUDIO_URL` select target origins.
Repository commands provide dev, prod and local values. Run
`argc web-target-build local my` for its build and typecheck. The hosted backend authenticates requests but currently shares projects/saves
among authenticated accounts. Workspace tenancy remains separate work.

See [`../README.md`](../README.md) for dependency direction and release commands.
