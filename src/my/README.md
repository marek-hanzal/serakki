# Serakki Hub

<!-- @PLAYTEST Review explicit PlaytestNotice mounts and the temporary free Serakki claim; retain Mini and shared zero-cost Checkout behavior. -->

Hub is the public name of Serakki's account dashboard, catalog and games area.
Use **Serakki Hub** on first introduction and **Hub** in navigation and copy.
The account selector lives at `/my/hub`. Internal `my` module names and `data-ui`
identities remain implementation names. Game and Studio retain their own product names.

The document owner admits the account in its Effect Scope before cloud host
acquisition. [`MyLayout`](ui/MyLayout.tsx) provides that exact [`BrowserAuth`](../authentication/type/BrowserAuth.ts)
capability through React Context and never enters serialized route data.
Dashboard, Game and Studio share that identity during same-document navigation.
Retirement interrupts pending requests and discards their late results.

[`my-pages.css`](style/my-pages.css) scopes bold light primary action text, its dark
offset and static layered rose/violet lighting to the explicit account-page roots:
Hub, Profile, Welcome, MyGameLayout and the width notice. One gradient recipe combines
diffuse light pools, a faint warm wash and soft edge shading; the existing composition
markers position its main light behind artwork, the account selection or project cards.
It paints only the page background, without new artwork, overlays or layout changes.
Mounted Game and Studio, including their dialogs and portals, retain the same
product styling as desktop.
The product's root tokens supply control geometry even outside Canvas, so cloud
Studio and body-portalled controls do not depend on account-page presentation.

[`PlaytestNotice`](../playtest/ui/PlaytestNotice.tsx) mounts explicitly in the Hub,
Profile, Welcome and MyGameLayout as a full-width top bar outside their content
columns. The bar reserves its own space instead of overlaying page content.
MyLayout and the product roots do not
inherit it: live Game and Studio remain free of this account-page notice.

Route pending presentation waits one second while NavigationProgress reports
foreground work. My route components use Router's `lazyRouteComponent`, so their
client-only imports settle before route publication instead of suspending after
the previous page has disappeared. These explicit component importers set
`codeSplitGroupings: []`: automatic splitting must not wrap them in a second lazy
boundary that finishes preload before the actual UI import starts. Catalog Suspense and Game session loading keep
their existing owners and delay only their spinner by the same second.

[`MyViewportMinimumWidth`](constant/MyViewportMinimumWidth.ts) sets one 1280 CSS-pixel
minimum for every `/my` route, independent of device or platform. MyLayout keeps
its Outlet mounted at the admitted layout width, hides and inerts it while narrow,
and shows [`MyViewportNotice`](ui/MyViewportNotice.tsx) above product and portal controls.
[`useMyViewportController`](ui/useMyViewportController.ts) blocks hidden application
shortcuts without preventing native browser actions. Widening restores the same
route, drafts, overlays and accepted commands; it never navigates, resets or remounts them.
[`createMyViewportTickClockFx`](fx/createMyViewportTickClockFx.ts) supplies the cloud
host's existing TickClockFx and excludes every narrow interval. Installed Game and
Studio Board inherit that exact clock, so automatic simulation does not advance or
catch up for the covered time. Game Menu and Studio Manual mode retain their own
playback intent. Clock reads never wait for width: accepted saves, project autosave
and resource release can settle while the notice is visible. Unsubmitted form
values remain in their mounted owners; this notice makes no extra save promise.

Hub admission publishes the document lifecycle without reading private sound or
cheat preferences. Game and opened Studio projects await one lazy, document-owned preference
bootstrap before their routes load or mount. The Studio project list does not start it. Navigation interrupts only the
waiter; the shared read settles for later product entries and retires with the
document.

The preference owner admits the complete JSON before bootstrap publishes sound and
cheat projections together. A transport failure prevents product entry instead of
publishing independent defaults; reloading the document starts a fresh attempt.
Missing or malformed content retains the owner's shared default-snapshot policy.

`/my/` redirects to the canonical profile; `/my/dashboard` is removed.
`/my/studio` redirects to its Home index. [`MyStudioHome`](ui/MyStudioHome.tsx)
uses the same fixed handwritten product frame as Mini and Serakki, with no dashboard
rail. Its three-column grid starts with New project, then whole-card project links
showing only their title and configured icon, followed by the shared
[`MyDiscordCard`](ui/MyDiscordCard.tsx) invitation. Projects without icons use a folder
placeholder; invalid projects retain their validation error and cannot open.
The page reuses ProjectCatalogAtom and catalog commands for Open/Refresh.
[`useMyStudioHomeAdmission`](ui/useMyStudioHomeAdmission.ts) combines the native
Router's current history entry and pending state with catalog admission. New, Open,
Refresh and the card controls cannot compete with an accepted departure, including
before React renders its pending projection. Native Back restores the retained
Workshop's admission; accepted catalog work still settles in its existing Atom.
Project cards expose separate download and delete buttons outside their open link.
[`MyStudioProjectDownload`](ui/MyStudioProjectDownload.tsx) starts the directory picker
in the originating click, then uses
[`buildAndSaveStudioProjectFx`](../studio-build/fx/buildAndSaveStudioProjectFx.ts) to
prepare the selected project's existing output version and run Studio's shared
Build Save-as writer. It saves a playable Serapack, not an editable source export,
with the same streamed media, hashing, freshness checks and cleanup. The catalog
receipt owns progress and cancellation; Refresh or leaving the workshop retires it.
No Studio session, version mutation or second compiler is introduced. The shared
[`useProjectCatalogDialogsController`](../project-authoring/ui/useProjectCatalogDialogsController.ts)
and [`ProjectDeleteDialog`](../project-authoring/ui/ProjectDeleteDialog.tsx) capture
the exact project confirmation, block duplicate commands and show pending deletion.
[`ProjectRepository.deleteProjectFx`](../project-authoring/service/ProjectRepository.ts)
owns deletion independently of the page; the cloud repository drains autosave before
removing its root's files through RemoteFileSystem. Accepted removals stay hidden even
if the catalog reread fails; Refresh retries only the listing. New project
links to [`MyStudioNew`](ui/MyStudioNew.tsx) at `/my/studio/new`, under the same Studio
admission. Its illustrated page collects the exact Project ID and shows pending and
typed failure states inline. Cloud project creation checks fresh public, premium and
community catalog snapshots before any private storage or memory mutation through
[`assertUnpublishedProjectIdFx`](../project-authoring/fx/assertUnpublishedProjectIdFx.ts).
Every configured source must load successfully; licenses never filter this check.
Published IDs are rejected at the form field. Publication must recheck collisions
at its own admission boundary.
[`useMyStudioNewController`](ui/useMyStudioNewController.ts)
owns only the draft, submission identity and visit-bound navigation into the newly
created project's Studio. The existing
ProjectCatalogCommandAtom owns creation, canonical reread and settlement independently
of route retirement. A completed creation never repeats after a failed listing; Home
retains its listing retry. A different current history entry blocks that visit's
completion navigation. While the form remains mounted, native Back restores the
original entry's draft and navigation admission without repeating an accepted Create.
One visit-bound Atom owns opening the exact completed project and its navigation
settlement. A blocked or failed opening leaves the created ID intact and offers
Open Studio or Workshop; retry repeats only navigation, never Create. A pending
departure or retired visit cannot start another opening.
Both entry loaders join accepted work before refreshing. The desktop Create dialog
retains its existing presentation and lifecycle.
[`createMyStudioProjectIconAtomFn`](atom/createMyStudioProjectIconAtomFn.ts) reads the admitted
canonical project's icon identity without opening a Studio session. Each mounted card memoizes its Atom by exact catalog receipt, avoiding structural memoization of display metadata. That owner retains a scoped resource-URL lease; refreshed receipts and route
retirement release old leases. MediaImage retains lazy signed loading, and missing
or failed images use the placeholder. No new API or independent catalog cache is added.
Cloud Game and opened Studio projects retain their own settlement and guarded return
navigation. Studio exit returns to `/my/studio/home`; project URLs remain under
`/my/studio/$projectId`. MyLayout retains only admitted account context and the route
outlet; the former My/MyDocument sidebar presentation is removed.

The cloud Game and Studio parent routes read fresh account grants through
[`readHttpEntitlementsFx`](../entitlement/fx/readHttpEntitlementsFx.ts) before
preferences, private child loaders or product sessions start. Missing runtime
access replaces the URL with that edition's Claim; missing Studio access without
the Serakki runtime replaces it with Claim Serakki. An exact `studio` grant admits
Studio independently of Product code or runtime grants. Base-game owners missing
Studio or the exact Mini/base Serakki content grant instead stop at
[`MyProductAccessFailure`](ui/MyProductAccessFailure.tsx), without a Claim/Home loop
or another purchase. Its Back to Hub action borrows native visit admission;
pending departure blocks another return, and native Back restores the
failure screen. Other Serapack source/content admission stays with the backend.
Only this local typed denial gets that status; failed reads, defects and
interruptions retain their complete route failure. These cloud presentation checks
grant no API access and do not change desktop Game/Studio admission.

[`MyProfile`](ui/MyProfile.tsx) is a standalone fixed desktop page in the handwritten
account style, without the Studio dashboard rail. It displays only the admitted
email, sign-out and whole-row Mini/Serakki links. An exact `studio` grant adds a final Serakki Studio row linking to `/my/studio/home`; without it that row is absent. Its cancellable loader shares
[`readMyGameAccessFx`](fx/readMyGameAccessFx.ts) with Hub: exact runtime grants
select each collection; absent grants select its claim page. Failed ownership reads
remain route errors. Links do not preload, and no public catalogs, preferences or
product runtime are acquired.

Hub and Profile product links borrow [`useMyVisitNavigation`](ui/useMyVisitNavigation.ts):
only the current native history entry may open Mini, Serakki or Studio while the
Router is idle, including before React projects a pending departure. Native Back
readmits the retained cards and rows. The guard neither rereads access nor retires
accepted mail, contract-download or sign-out operations.
Profile's header return to Hub borrows that same page guard, including before the
disabled projection renders; Back restores the same header and account controls.

Profile also mounts [`MailSubscriptions`](../mail-subscription/ui/MailSubscriptions.tsx)
for separate release, paid DLC and free DLC choices. Their own protected SQL read
and immediate transactional updates remain independent of runtime grants and
product preferences; failed reads and writes recover inside that section.

[`MyGames`](ui/MyGames.tsx) at `/my/hub` borrows the admitted account context
and owns its standalone canvas without the dashboard rail or section header.
Its fixed two- or three-column row retains the same layout above the shared minimum
width, with clearance around vertical separators. Its loader borrows the existing thirty-second account projection through
`MyCatalog.readEntitlementsFx`, without acquiring product or pack catalogs.
The same snapshot projects runtime `serakki` directly to its collection, so the
current offer never hides an existing owner's entry. Each product is one whole-card link, with a raised hover treatment and an inset action label. Owned entries distinguish Explore Mini and Explore Serakki; Studio uses Open Studio. Feature `mini` links to the handwritten `/my/mini/home`;
its absence presents Make it yours linking to `/my/mini/claim`. Feature `studio` adds a third, final Studio entry in the same product selection, linking to `/my/studio/home`. Without that exact grant, Studio is absent; Product codes and Serakki runtime ownership do not imply it. The same shared access read supplies Profile and Hub, without another request. None of these links preloads; Studio entry retains its independent protected admission.
Mini Home admits current grants through the existing bounded HTTP reader rather
than using that display projection as access truth.
Missing runtime access redirects to Claim. Failed reads remain route errors,
never missing-access evidence, and route or document retirement cancels the waiter.
These presentation checks grant no protected API access. Live Stripe catalogs and preferences are not read;
unowned Serakki invitations borrow only compiled configured-offer availability.
[`MyGameLayout`](ui/MyGameLayout.tsx) shares the fixed desktop frame for the handwritten
Mini and Serakki zones, with an explicit edition and a product header:
Hub returns to the selector, the centered brand names the current product,
and Profile plus Sign out icons borrow the exact document account. Studio New replaces
the header back link with its guarded return to Workshop. Their hover
changes only icon color, without tooltips or borders. Header navigation does not preload private data. The shared
SignOutButton retains its existing admission, cancellation and retry owner.
The shared Hub/Profile links borrow native visit admission, including before React
projects a pending departure. Back restores the retained header. A custom back
control keeps its own admission; Serakki Welcome composes its Hub guard with notice readiness.
[`MyMiniClaim`](ui/MyMiniClaim.tsx) presents an invitation and illustrated story.
Its route reads fresh protected SQL grants and redirects a current Mini owner
to `/my/mini/claim/welcome`. No public catalogs or preferences are acquired.
[`useMyGameClaimController`](ui/useMyGameClaimController.ts) owns one exact catalog and license's
accepted intent and attempt-bound retry. Its native visit guard admits new hero/footer
claims only while the Router is idle on that exact entry; the paid Serakki links
borrow the same guard. Both Claim pages' Terms links also reject pending departures
synchronously and project that guard without another owner. Native Back readmits
the retained invitation and its Terms link. This admission
does not retire an accepted claim or replace its settlement owner.
Explicit Retry after a failed claim borrows the same guard; pending departure
keeps the failed attempt intact, and Back readmits Retry. Post-confirmation
Refresh access stays with the accepted Checkout owner.
The admitted attempt retains its completion
continuation, so callback-only rerenders preserve confirmation and refresh-only retry.
Catalog replacement or unmount retires that acceptance; old callbacks cannot start,
retry or complete its successor. Claim Mini and Claim your adventure mount inline
[`MyGameClaimProgress`](ui/MyGameClaimProgress.tsx) for `serakki-mini` in EUR;
server admission enforces Mini's zero price. The shared claim controller requires a
configured final-zero offer and leaves accepted progress mounted. Space is reserved at both entry
actions; one mounted progress owner reports the real preparing, confirming and
reconciling stages from the shared Checkout Atom. No modal or timed progress is
involved. The shared Checkout owner retains confirmation, reconciliation,
refresh-only retry and cancellation on route retirement. After reconciliation, Mini verifies the
accepted `mini` grant before navigating to Welcome, only while the exact Claim
history entry is current. A different current entry blocks completion navigation
even while the retained Checkout finishes confirmation and reconciliation. Native
Back restores the original entry's navigation authority without restarting the
accepted purchase; a newly parsed location object is not a new entry. Missing access remains a
refresh-only retry and never starts another purchase. Welcome independently checks
fresh account grants and redirects missing access to Claim. It displays
[`MyGameWelcome`](ui/MyGameWelcome.tsx) for Mini and links to Mini Home. Mini also
offers a smaller direct-play link to the existing Game Board route with the exact
`serakki-mini` package ID and no preloading; Game retains its live access admission
and saved-session lifecycle. Serakki Welcome continues to Hub. Both product welcome pages
remain available on repeat visits; existing ownership never redirects away from them.
The continuation and Mini direct-play controls borrow the mounted native visit
guard: pending departure blocks another navigation, and Back restores the retained
Welcome. Purchase notice readiness and accepted settlement keep their own owner.
Both welcomes load the account's original paid purchase confirmations through the
existing private backend connection and show that edition's protected download
before continuing to Mini Home, Mini Game or Hub. Downloading/reading is optional; no additional
claim checkbox or paid-form interaction is added to zero acquisitions. Profile
places the same original document downloads beside the corresponding product
navigation: Mini documents under Mini and other purchases under Serakki, without
requiring current gameplay access or repeating a separate document panel.
The private document list omits acquisitions whose frozen offer has a final zero
price, including fully discounted offers. Current catalogue prices never hide a
paid purchase's original document; zero-claim evidence remains stored privately.
Routes propagate document-read failures rather than claiming a missing copy is
ready. No additional purchase email is sent by this flow.
[`MyMiniHome`](ui/MyMiniHome.tsx) links its whole Mini card to the exact
`serakki-mini` Game without preloading it. Its Serakki invitation projects the same
entitlements accepted by Mini admission: runtime `serakki` links to the Serakki
collection, and its absence links to the Serakki offer. No second ownership read
or public catalog acquisition is added. Both cards borrow
[`useMyVisitNavigation`](ui/useMyVisitNavigation.ts): only their mounted native
history entry may navigate while the Router is idle. Native Back restores the
retained Home; a retired frame cannot reclaim it. Catalog and Workshop admission
compose this same guard without replacing their command settlement owners.
Both Home Terms links borrow that same navigation guard and its disabled projection;
pending departure cannot be replaced, and native Back readmits the retained link.
Both product homes share
[`MyDiscordCard`](ui/MyDiscordCard.tsx), the public site's Discord invitation;
Serakki places it after the published packs in the same three-column grid. An exact
`studio` grant from the same mounted entitlement snapshot inserts a Studio card
between those packs and Discord, linking to `/my/studio/home` without preloading.
Mini desktop downloads reuse the shared
platform matrix, artwork-card presentation and account-bound issuance; the same
admitted snapshot's `desktop-mini` grant selects their visibility. A full Serakki
Product alone includes Mini play, not Mini installers. No catalog read is needed.

Both editions' Claim, Welcome and Home guards, plus Serakki Checkout admission,
read fresh protected SQL grants instead of the display cache. Neither stale owned
nor stale missing ownership can override current entry or loop Claim and Home.
Welcome and Home share [`readProductRouteAdmissionFx`](fx/readProductRouteAdmissionFx.ts)
with the admitted cloud fetch capability; explicit Checkout-return reconciliation
still precedes admission. Welcome displays the same product welcome composition
with Serakki copy and a link to its Home. It admits only the Serakki runtime and
redirects missing access to Claim. The offer redirects an existing runtime owner to the collection;
the collection redirects missing runtime access to the offer. Failures stay route
errors, and the exact navigation signal cancels its waiter. Admission loads no public catalogs or preferences; Serakki Home then mounts its CDN-backed collection. [`MySerakkiClaim`](ui/MySerakkiClaim.tsx) uses the same accepted-claim controller,
inline progress and Checkout owner as Mini, with `serakki` in EUR. Both actions
read the same compiled availability and final offer through `readConfiguredOfferFn`;
neither imports infrastructure JSON nor offers a currency switch.
A configured final-zero offer enables inline claim; a nonzero Serakki offer links both actions to `/my/serakki/checkout`, with its authored final EUR amount plus tax. During playtest,
Mini keeps its explicit zero price; Serakki follows its authored final offer. After refresh the shared controller
requires the exact edition's runtime grant, then the still-current route visit may
open its own Welcome. Mini access alone never completes a Serakki claim. Missing,
inactive and unpriced offers remain unavailable. No catalog request or new cache
is involved. The offer presents the
base economy game, base Serapack, Studio and desktop access separately from possible
future free additions, separately purchased DLC and creator-dependent community
content. Claim and Home copy distinguish the full desktop Game, included Studio and
acquired content from supplementary browser play, remote saves and hosted Studio
storage at no additional fee. Paid content requires the same licence in either
runtime. Their Terms links explain hosting limits, suspension and retirement;
ending hosting alone does not end lawful use of obtained desktop copies. Mini's
Claim and Home retain Mini's own free desktop licence and explain the same
supplementary status for its browser play and remote saves. These statements add no
future-content promise and leave the free playtest and its account reset unchanged.
[`MySerakkiHome`](ui/MySerakkiHome.tsx) integrates the official collection:
all published Public and Premium packs remain visible in three columns, with the
base Serakki Game first and Mini second. Names and covers come only from CDN
pack metadata. Read-only cards retain missing-access games without a Play link;
exact runtime plus content Features admit playable cards independently of the
source Product. Serakki's Product includes Mini runtime and content access.
The same mounted snapshot selects `desktop-serakki` for desktop downloads;
runtime or content ownership alone never exposes them. The Serakki Discover
link on Hub enters the offer without preloading; that route redirects current
runtime owners to their collection.

[`createMyCatalogFx`](fx/createMyCatalogFx.ts) owns one admitted document's
presentation cache over exact configured sources. Public products and game
cards use plain credential-free CDN fetch; only entitlements use the account-bound
fetch capability; Checkout uses that same account-bound transport. Native Effect caching shares pending reads and retains successful
products and pack sources for five minutes, ownership for thirty seconds. Failed
or interrupted reads are not retained. Scope retirement interrupts producers and
invalidates cached values; the cache never enters SSR or serialized route data.

[`useMyCatalogController`](ui/useMyCatalogController.ts) uses a shared native
Effect Atom keyed by that exact capability. Atom/AsyncResult and Suspense own
async presentation. Published Public and Premium packs supply discovery without
joining Stripe offers or using Product ownership to hide content. Community
publication remains available to its existing owners, outside this collection.
Every card retains its exact source and project identity. Mini requires `mini`
plus `serapack-mini`; other official packs require `serakki` plus their exact
`serapack-<projectId>` grant. Missing grants or unavailable ownership leave cards
read-only. Whole-card links do not preload Game, whose acquisition independently
checks current SQL. The former standalone catalog routes and portal are removed.
Game exit selects Mini Home for the Mini package and Serakki Home otherwise.
Refresh first reconciles current entitlements through the shared Stripe synchronizer,
then accepts its returned SQL projection into the same thirty-second ownership cache and refreshes the mounted CDN reads without a second entitlement request.
A synchronization failure remains visible and preserves the previous SQL snapshot.
Separate refresh commands run in order through publication; each performs its own
synchronization. When an older pending ownership request settles, its reader uses
the still-fresh accepted cache value if Refresh replaced that request’s entry.
Refresh settlement invalidates public projections on success or failure; failure
does not evict or extend ownership freshness.
A catalog retry is admitted only by its current history entry while no navigation
is pending, including before React renders the disabled control. Native Back
restores the retained view's retry admission. Play and the Studio card borrow this navigation
guard without blocking on an ongoing catalog refresh. This gate does not replace the
refresh Atom or cancel an already accepted refresh; its settlement still refreshes
any surviving shared projection.
A subsequent server-side SQL read failure accepts no browser value and does not roll back the completed synchronization. Last-waiter cancellation interrupts
the shared Effect read. There is no generic query client or query-options layer.

Terraform publishes applied Stripe offers to CDN `catalog/stripe.json` and
current storage game cards to `catalog/games.json` at each source root.
These static projections supply products, versions and covers using exact pack
identity and channel. Personal ownership reads the current account-scoped SQL entitlement snapshot through the API. Pack discovery neither creates an offer nor starts Checkout. Expected provider/source
failures remain independent, retain other available data, and never become empty
ownership evidence. [`Checkout`](ui/Checkout.tsx) presents a single EUR price.
Explicit applied prices enable new Checkout actions; unpriced Products are unavailable.
Owned Play and Downloads remain entitlement-driven.
[`useCheckoutOfferController`](ui/useCheckoutOfferController.ts) owns
explicit purchase selection for the exact catalog capability, Product ID and license.
Replacing that identity requires a fresh click.
Same-Product publication preserves the accepted selection even when current pricing
is withdrawn. Retired controls cannot affect a successor. A failed creation or
provider opening offers a fresh attempt with the exact accepted consent; confirmed
orders only offer access refresh and never repeat payment.
[`/my/serakki/checkout`](../@routes/my/serakki/checkout.tsx) admits the account and
redirects existing runtime owners to Home. [`MySerakkiCheckout`](ui/MySerakkiCheckout.tsx)
uses MyGameLayout and the single published EUR offer. Its
custom Back, unavailable-offer Reload and Terms/License links borrow the same
Router visit guard: pending departure rejects them synchronously, and native Back restores the same
retained Checkout without recreating accepted payment or reconciliation work.
Reload remains a native document navigation and is readmitted after Back. Its short
purchase information distinguishes the desktop licence from supplementary hosting,
links Terms and the Application Licence, and preserves provider terms and statutory
rights. Paid checkout requires an initially unchecked immediate-supply acknowledgment
for the exact current published text. Changing that text does not silently accept
a new version or alter an already running payment; zero claims omit this control.
Paid offers also require a billing country from the published applied market list.
The existing Studio Floating UI/Fuse picker supplies selection and search.
[`useBillingCountrySearch`](ui/useBillingCountrySearch.ts) owns the native language
subscription and derives the country options and search index. It keeps no locale
or selection copy; `languagechange` updates only the search vocabulary.
`Intl.DisplayNames` supplies English labels and English, Czech and browser-locale
search terms, including short forms; there is no authored country-name dictionary.
An explicit supported region in the browser locale is an optional initial hint;
it never replaces a manual choice or requires an IP/location service. Selection
freezes with the consent and prefills the mapped Stripe Customer; the final editable
country inside Stripe remains authoritative. Zero claims omit this selector too.
[`CheckoutPayment`](ui/CheckoutPayment.tsx) renders the existing provider mount and
status directly in that page, without an Overlay or a second payment pipeline.
The offer, billing country and exact consent stay in the left column. The right column starts
with a flat purchase Status and content-sized Buy action, then animates progress,
the provider form or recovery in that same position. Its loader remains until
Stripe populates the retained native mount. No card or repeated Product heading
surrounds these statuses; accepted checkout has no selection-change action.
The mounted Checkout Atom still owns creation, SDK confirmation, cancellation and
refresh-only recovery. Route departure destroys late SDK instances; an old visit
cannot navigate its successor. Price and payment fields remain provider-controlled.
A provider confirmation first replaces the route with its reload-safe completion
marker; that successor owns reconciliation, so the retired payment never refreshes twice.
A completed Serakki Home return forwards to Checkout with the return marker.
The existing Atom starts in refresh-only mode there, without requiring public offer
availability or creating a Session. Only reconciled `serakki` ownership opens
Welcome and consumes the marker. A pending or failed reconciliation remains
refresh-only, including after reload. Mini retains its existing inline claim and
[`reconcileMyCheckoutReturnFx`](fx/reconcileMyCheckoutReturnFx.ts) Home return path.
Cancelled returns only invalidate presentation. Both refresh the exact document's
[`MyCatalogAtom`](atom/MyCatalogAtom.ts); the query marker itself proves no payment. This projection grants no Game, Studio or media access.

[`DesktopDownloads`](../desktop-download/ui/DesktopDownloads.tsx) shares the Windows EXE, macOS DMG and Linux AppImage cards between the Mini and Serakki collection pages. ZIP alternatives are not offered or admitted by the download API. Cards name only the offered platform/architecture and format; one always-visible System requirements section immediately below them owns the repeated OS and graphics copy. Its Windows 10+ and macOS 13 Ventura+ baseline follows the pinned [Electron 45.0.0 platform support](https://github.com/electron/electron/blob/v45.0.0/README.md#platform-support). Ubuntu testing is owner-confirmed; other Linux distributions retain the upstream supported-release condition without a testing claim. Graphics follows the existing WebGL-or-WebGPU startup admission. No unmeasured CPU, RAM or performance minimum is published. Missing desktop access starts no purchase. The shared DesktopDownloadButton binds the document account and requested file and enters `POST /api/my/download`; that server route reads current SQL after live-session, ban and budget admission. Only `desktop-mini` or `desktop-serakki` admits its respective edition. Mini uses public CDN bytes; Serakki receives an exact-file one-hour signature. The server records the canonical unsigned CDN URL, admitted user and first request's DB time in `user_download` before returning a destination. A unique `(user, url)` constraint and conflict-ignore insert preserve that first record under repeated or concurrent requests; repeats still recheck entitlement and issue a current destination. The request carries no source-page path. Failed evidence writes prevent issuance. This records the first request per account/file URL, not completed transfers. No signed destination is retained by the UI or its catalog cache. Desktop downloads remain behind My admission; the public landing offers registration.

Linux downloads for both editions are temporarily paused while the Steam overlay
crash is investigated. [`readDesktopDownloadUnavailableReasonFn`](../desktop-download/fn/readDesktopDownloadUnavailableReasonFn.ts)
owns the shared website availability and short unavailable notice. Linux cards stay
visible and disabled; the issuer rejects these files after entitlement admission,
before recording a download or issuing a public or signed destination. Windows and
macOS downloads, installer packaging and existing CDN objects are unchanged.

Download admission and URL launch also borrow the mounted Home's native visit
guard. A pending departure blocks new issuance and late URL launch without
replacing the accepted request's Atom. Back restores admission but never replays
a discarded destination; another click requests a fresh URL. Account, file and
registry replacement still retire the request's own lifetime.

Browser Serapack entry shares that first-request evidence owner. After fresh cloud
content admission, [`gamesReadFn`](../game-catalog/serverfn/gamesReadFn.ts) records
the admitted account and canonical absolute Board URL through
[`recordUserDownloadFx`](../user-download/fx/recordUserDownloadFx.ts). Mini and every
other admitted Serapack use the same `(user, url)` rule; card clicks, Welcome's
direct entry and deep links converge on that server operation. This records an
admitted content request, not successful initialization or time played. Catalog
browsing and native Game reads do not write browser-entry evidence.

Public `/login` and `/register` belong to authentication and registration owners.
They acquire no Game or Studio host and share only the immutable Serakki brand
and authored account artwork with this dashboard.

[`/my/welcome`](../@routes/my/welcome.tsx) is a hidden account entry, absent from
the dashboard rail. Successful registration OTP verification lands here in the
browser where the code was entered. Its cancellable loader calls registration completion before rendering
[`MyWelcome`](ui/MyWelcome.tsx); there is no effect-driven fetch in the view.
Completion records the first verified Welcome time, grants the initial role and
ensures the existing Stripe Customer binding. A complete account only reads its
settlement on revisit, without writes or another welcome mail. Newly completed registration sends a best-effort welcome with canonical legal attachments after settlement; a mail outage leaves the account usable. Generic registration stays on this
URL; Continue opens `/my/hub` by default or the validated requested return. The landing’s exact same-origin Mini Claim intent skips this greeting after settlement and account-identity checks, using a typed route redirect. Other returns do not trigger automatic navigation. An expired session returns to login with this Welcome URL as its destination;
setup failures leave My for the public retry document. Continue borrows the mounted native
visit guard: pending departure rejects another continuation, and Back restores the retained
Welcome. A completed return change rebinds only Continue to the resolved native entry.
No registration receipt, cookie, pending
record, extra protocol route or new hosting rule is involved.

## Purchase confirmation before first use

[`Serakki Home`](../@routes/my/serakki/home.tsx) and
[`Studio Home`](../@routes/my/studio/home.tsx), after their current access
admission, check the same pending paid document notices and redirect to the
existing Serakki product Welcome. Studio checks before loading its project
catalog. Both entry paths share the original document's display record; the
Welcome admits either current Serakki or Studio access without granting Game
access. Studio introduces no separate welcome or acknowledgment. Hub, Game routes and download
controls introduce no UI notice guard. Mini and free claims have no additional stop.

[`MyGameWelcome`](ui/MyGameWelcome.tsx) offers the exact original protected
documents and explains that they remain in the profile. Its
[`display controller`](../purchase-contract/ui/usePurchaseWelcomeController.ts)
automatically records the visible, rendered notice; loaders, preloads, hidden
documents and offscreen notices do not record display. This is availability
information, not reading, downloading, a new agreement or a second
immediate-supply consent. There is no modal or confirmation control. The Serakki
Welcome continues to Hub after the write and a fresh pending read; failure stays
retryable. The exact account, Welcome input and Atom registry own the operation;
retirement aborts transport and retained controls cannot write for a successor.

The shared `user_notice` record belongs to the original private document identity
and hash. Its first recorded display applies across both entry paths and later
sessions. The backend independently checks pending paid notifications before a
non-Mini Game acquisition or full installer issuance; it does not issue content
or download evidence while one remains pending. Direct Game entry retains its
existing failure screen; direct installer issuance returns 409. They do not
redirect through Welcome themselves. Document retrieval and profile
access stay independent of game access. No extra purchase email or forced reading
is introduced. Core engine state, saves, Studio authoring and native desktop
startup retain their existing ownership.
