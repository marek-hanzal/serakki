# Serakki website

An English, static website built with TanStack Start, React, and Tailwind CSS 4.
It shares the repository's exact dependencies and lockfile; it has no separate
package manager, font provider, analytics, external embeds, CDN, or runtime API dependency.

## Commands and delivery

Run commands from the repository root through `argc`:

- `argc website:dev` starts the source development server on port 4173.
- `argc website:build` prerenders the declared documents, then typechecks the site.
- `argc website:check` runs Biome, builds/typechecks, checks dependencies, and rejects duplicate code.
- `argc website:preview` builds current source and serves only `.out/website/client`
  on http://127.0.0.1:4173/ with a plain static file server; `--port` allows a
  separate preview alongside the development server.

The Website workflow checks, builds, and publishes only by manual dispatch:
select **Run workflow → Branch** in GitHub Actions,
or run `gh workflow run website.yml --ref <branch>`. The workflow must exist
on the default branch for GitHub to expose its manual trigger, and the selected
branch must contain it. The build checks and prerenders the selected run's exact
commit, then publishes only `.out/website/client` into `marek-hanzal/serakki-game`
on `gh-pages`. It reuses `SERAKKI_GAME_RELEASE_TOKEN` with Contents write access to
that public repository. The push triggers its existing Pages deployment; releases
preserve the custom domain through `CNAME` and bypass Jekyll with `.nojekyll`.
Identical builds produce no new commit. Publication runs share one concurrency
group and do not cancel a running release. Game releases and source pushes never
trigger Website. No production Node server is needed.
The site targets the official domain https://serakki.dev/
at its origin root. Repository-subpath hosting would require changing the Vite
base, public URLs, router basepath, and SEO metadata together.

## Documents and ownership

`spa.enabled` is explicitly false. Start renders real documents at `/`, `/game/`,
`/editor/`, `/agents/`, and `/download/`, each with its own title, description,
canonical URL, and social metadata. Every route has an `index.html`; native links,
scrolling, and video controls work without JavaScript. Standard Start scripts
hydrate React when JavaScript is available; internal anchors still navigate whole
documents. No client interaction is required to read or navigate the website.
Unknown URLs receive the host's real 404, never the home page as an SPA fallback.
The original home-page fragment IDs remain available.

`/editor-demo/` is a separate static internal document for the landing's
same-origin live Editor frame. It has no site chrome and is excluded from indexing
and the public sitemap; its actual Editor starts in the browser. It has its own
Vite build and TypeScript project, so the application's router registration does
not merge with Start's public website router. The five public
documents retain native navigation and their own SEO metadata.

`src/@routes` composes domain-owned React surfaces under `src/<domain>/ui`.
`site-shell/ui/SiteShell.tsx` owns shared navigation and footer;
`site-head/fn/readPageHeadFn.ts` owns per-document SEO projection.
`ui/style/tokens.css` owns semantic colors, fonts, type sizes, spacing, and media
radius through Tailwind's `@theme`; `site.css` owns shared document layouts and landing chrome.
`home/style/desktop-home.css` and `home/style/mobile-home.css` own independent landing
layouts, scoped under `.home-desktop` and `.home-mobile` respectively. Other public
documents retain responsive layouts in `site.css`.
System serif and sans-serif stacks need no font downloads. Future custom fonts
should be licensed local WOFF2 files and declared with local `@font-face` URLs.
The generated route tree is committed but excluded from formatting. The build
enumerates canonical document URLs explicitly to avoid duplicate sitemap entries
for slashless paths and fragments. The native sitemap uses the correct protocol
namespace; this Start version generates an incorrect namespace. Add each new public route to `pages` in
`vite.config.ts` and `public/sitemap.xml`.

The landing page has two independent compositions of the illustrated “What if?”
journey. `home/ui/Home.tsx` selects `DesktopHome` at 1280px and above or `MobileHome`
below it. Each root owns its JSX, reading order, illustration placement and scoped
stylesheet; tuning one never requires overriding the other. They share portal artwork, the hero invitation and animation behavior through
concrete leaf components. Mobile owns shorter story copy and its own sequence:
curiosity, a growing world, Editor authoring with an agent invitation, then playing.
Its centered illustrations follow the explanation; fixed illustration frames retain
scroll-driven corruption and offscreen artwork progression without moving text.
Desktop composes playable experiments, production and Editor authoring; mobile
composes the illustrated story without application demos or their accompanying verse. Its chrome overrides are scoped to
`body:has(.home)`; the other documents retain their own layouts. Decorative motion
uses optional native view timelines and no hidden-on-entry content. The production
scene's right background layers Teddy Bear and Corrupted Faith Bear in one fixed
frame. `home/ui/MakingBear.tsx` binds their complementary opacity to Motion scroll
values: normal when the frame enters the lower viewport, corrupted as it passes
toward the top. Scrolling back reverses the blend; it never queues or awaits viewing.
A successfully started Cure job crossfades the bear healthy and overrides scroll
until page refresh or Restock & restart. `DesktopHome` owns the healed state; restarting
the demo clears it and blends the live scroll contribution back in over 0.8 seconds.
The normal bear remains until the corrupted image loads, including without JavaScript.
Each `BoardDemo` stops wheel propagation to the canonical canvas camera without
preventing the browser’s default scroll, on both the landing and `/game/`.
No scroll position is rewritten. `scroll-artwork/ui/ScrollArtwork.tsx` observes
only its own illustration visibility, without scroll listeners or remote section
landmarks. Each place declares an ordered list of variants. An illustration must
decode and reach painted frames with at least a quarter of its frame visible in
the active document before it can advance. Leaving the viewport then applies
exactly one next variant; returning presents that variant before another departure
can advance again. Both foreground and optional background decode before the swap,
and a fresh geometry check after decoding prevents a visible replacement if the
user returns during loading. Failed loads preserve the current illustration.
The companions progress from Puppy With Fawn to Well Fed Beagle, then adult Beagle
with Bio-Waste behind him. The hero's Forest Portal becomes Mining Portal, Base
Camp becomes Gem Mine, and Amethyst Cow becomes Pickaxe, each after its own first
viewed visit. The camp's initial illustration uses `home/ui/CampArtwork.tsx`:
local visitor time from 07:00 inclusive to 17:00 exclusive selects Base Camp without
a lantern; the remaining hours select Lit Base Camp. Two fixed, responsive picture
layers use the bear's complementary opacity blend over 0.8 seconds with ease-in-out,
only after the selected image decodes. Native HTML starts unlit; client time can
then light the lantern. A lightweight timeout rechecks local time roughly once per minute; hidden documents
suspend it and focus/visibility return rechecks time immediately. Once the viewed camp leaves the viewport, Gem Mine replaces
the complete lighting component and retires its timer. Final variants persist until refresh. Their fixed frames preserve
layout; all swaps happen outside the viewport. The original illustrations remain
in native documents without JavaScript.
The lit camp layer is requested only when local time selects night, and mounts after
the matching desktop or mobile image decodes. Daytime and native documents download
only the unlit layer. Illustration decoding is asynchronous; offscreen companions
and bear layers use native lazy loading, while the hero portal is eager and high-priority.
`DownloadWorld` uses the same visit controller: two mirrored British Shorthairs
become Fighting British Shorthairs in the portal, then British Shorthair Shorn.
Its `seenRef` tracks the cats' current frame. `offscreenRef` bounds the union of
current and incoming cat poses rather than the whole portal: the pair-to-fight
boundary includes the low mirrored cats and the portal center, while fight-to-shorn
can retire once the shorter path/portal-center region leaves. A fresh geometry check
still prevents a swap while either pose would be visible. Seeing the portal alone
cannot advance the cats. The shorn cat sits lower, midway down the stepping-stone
path, and persists until refresh. Other scroll artwork keeps its original host
boundary when no `offscreenRef` is supplied.
Below 1280px the landing keeps its native copy, links, illustrated journey, scroll
artwork progression, bear corruption and four independent animation pools. Boards,
production lines and the embedded Editor are omitted from the mobile composition.
Desktop Cure remains part of the production demo; mobile keeps the reversible
scroll bear rather than adding a replacement crafting interface.
`Home` puts each root behind a TanStack Start `Hydrate` boundary with its matching
media strategy and automatic chunk extraction, without prefetching. Only the chosen
root becomes interactive. Static prerendering emits both complete compositions;
the render-blocking stylesheet selects the visible root at 1280px before first
paint, so desktop never starts with a mobile layout. The hidden root remains native
HTML until its media query matches; its JavaScript is not prefetched. Each root has
its own fragment targets (mobile uses `mobile-` prefixes), preventing hidden markup
from capturing visible links. Navigation uses CSS-selected ordinary links too,
including the desktop download anchor before JavaScript loads.
The landing route links `home/style/home-document.css` directly in its native head.
It assembles both scoped layouts and the shared illustration frames before first
paint, independent of deferred JavaScript and development-server CSS discovery.
Images therefore never appear at their source dimensions while a root loads;
the mobile and desktop JavaScript boundaries remain separate.
`viewport/ui/useDesktopViewport.ts` owns the shared 1280px query and live viewport
subscription. Each home root supplies its own server snapshot to preserve native
HTML during hydration, then gates its complete composition on the live query.
Crossing the boundary retires the old composition and starts a fresh one, including
artwork progression and desktop Cure state; hidden hydrated roots retain only their
viewport subscription. Ordinary route links load native documents; media hydration
is an initial-document optimization, not a client-navigation exclusion guarantee.
`DesktopHome` and `GameOverview` also defer application demos with desktop media
hydration. Each demo gates runtime mounting on the viewport hook: parent updates
can hydrate a deferred boundary early, so media hydration alone is not an
application-runtime exclusion guarantee. The Editor iframe is absent from server
HTML and mounted only on desktop. `/game/` retains desktop Board/production posters
as native fallbacks; `viewport/ui/DesktopDemoImage.tsx` substitutes a transparent
native picture source on mobile so hidden posters do not download without JavaScript.

`viewport/ui/useNearViewportAdmission.ts` defers first Board, production and Editor
acquisition until their frame approaches within 600px of the active viewport.
Admission latches and its observer retires: scrolling away never destroys initialized
sessions, edits, music or jobs. Manual Reset or production activation can start a
demo immediately. Desktop exclusion still applies. The landing's pending healing
frame reserves its initial two-recipe height; once ready, authored Hide may shrink it.
`artwork/ui/useAmbientArtworkMotion.ts` observes only the root's decorative infinite
loops and the footer's ambient light. Offscreen or hidden-document loops pause at
their current phase and resume on return. Native animations remain enabled without
JavaScript. Story pools keep their existing completion and admission rules.

Without timeline support, artwork stays in its composed position. There is no video
on the landing page.

`home/ui/EdgeEasterEggPool.tsx` owns each section-edge row's independent animation
pool, visibility admission and image decoding without changing document layout.
`home/ui/homeAnimationPools.ts` declares four pools used by both roots: `curiosity` contains Bear/Beehive,
`making` contains Ghost/Pumpkin, `authoring` contains Wolf/Sheep, and `arrival`
contains Livestock Parade above the footer. Each admitted visit randomly picks one complete scene from that row's pool.
Adding an animation means adding its descriptor to that row; a descriptor declares
its image sources and standalone scene component. The scene owns its entire story,
CSS sequence and duration, and calls `finishFn` when it finishes. The pool never
coordinates individual story steps or assumes a common duration.
Admission requires half the row inside the middle 60% of the active viewport,
20% away from either top or bottom. Pixel insets track viewport height, including
resize. Selected images decode before mounting the scene, with a fresh geometry
check before starting. Story rows admit only one scene per visit; remaining in view
does not loop. Leaving and returning rearms the row. An active story continues offscreen
and cannot overlap another: if the row returns while it is playing, the next scene
waits for completion and starts only if that new visit is still visible.
Scenes unmount when their final animation finishes, leaving the edge clear.
A failed image load skips that visit; the next visit makes a fresh random choice.
Visits reset on page refresh.
`home/ui/WolfChase.tsx` owns the Wolf/Sheep descriptor and concrete scene.
`WolfChase` uses the existing 90 px bottom padding of the Editor section. Once the edge is
visible and all three images have decoded, Wolf chases Sheep from the left edge over four seconds.
Sheep runs at constant speed while Wolf closes the gap, matching its speed at contact.
At four seconds the blur starts while both coast to a smooth stop over two more seconds.
Both blur out and Well Fed Wolf resolves from the blur, idles for about three
seconds, crossfades back to Wolf, turns and walks back off the left edge. The complete scene takes 13 seconds and reports completion after Wolf's return;
its CSS sequence remains local.

`home/ui/GhostPumpkin.tsx` uses the production section's existing 65 px bottom padding.
Ghost floats in from the right over four seconds to a pumpkin at 70% of the edge width.
At 15% of that journey Lit Carved Pumpkin begins materializing ahead of it.
The final second decelerates smoothly; the blur starts just before Ghost reaches the pumpkin.
Ghost enters the pumpkin and both blur
into Jack O Lantern, who waits about half a second before walking back out to the
right over 2.2 seconds. The complete scene takes 7.3 seconds and leaves the edge clear.

`home/ui/BearBeehive.tsx` uses the experiment section's existing 80 px bottom padding.
Bear and Beehive materialize near 42% and 55% of the edge width. Bear hops toward
the hive over 2.4 seconds while materializing, starts blurring just before contact
and slightly overlaps the hive. Bear Chased By Bees appears during that blend
and runs back left with a
gentle acceleration. It fades out during the retreat, well before the page edge;
the hive lingers for about 1.5 seconds after Bear disappears, then blurs away over
1.8 seconds. The complete scene reports completion after the hive disappears at 9.9 seconds.

`home/ui/LivestockParade.tsx` owns the arrival row's standalone animal bustle.
Each play includes all eleven selected healthy livestock variants and four random
extras, shuffled into staggered arrivals from both sides. Cow, Pig, Sheep, Chicken
and Goose mix with Dirty Pig, Shorn Sheep, Golden Goose, Amethyst Cow, Faith Cow
and Flying Pig. Every traveller gets its own size, crossing duration (9–17 seconds),
entry delay, step rhythm and baseline. Original facing is corrected to its travel
direction; airborne variants float slightly above the others. The existing 120 px
arrival padding contains a fixed 100 px row, so the scene never moves content.
All fifteen crossing animations must finish before this cassette reports completion;
both directions share that same final signal. The arrival pool uses `repeatWhileVisible`:
after the initial middle-viewport admission, it keeps choosing fresh cassettes while
any of the row remains visible in the active tab. Leaving the viewport or hiding
the tab immediately unmounts the animals, releasing their CSS animations. Returning
starts a fresh cast after normal admission. The other three story rows still finish
offscreen. Failed decoding blocks that visit instead of creating a retry loop.

`site-shell/ui/SiteShell.tsx` places the landing's maker note, credits and footer
links in one continuous footer region with a single background. They use low-opacity warm and pink lighting,
a blurred Lantern and tree at the outer edges, and a few soft light specks.
Decoration is absolutely positioned, leaves the content layout unchanged and
never intercepts links. Only the ambient light slowly varies in opacity.

The dedicated pages retain their English content and selected local media. Editor
Connections copy reflects authored relationships rather than claiming acquisition
estimates. Serakki Mini is a free standalone player with a compact experience
based on the full game;
it also runs community games for free and receives care alongside the full game.
Mini does not contain the Editor. The full game includes the original author-designed
Serakki Experience and the Editor for community content. The landing mentions this
distinction, `/game/#editions` explains both offers, and `/download/` retains the same
product boundaries. Authoring invitations refer to the full game.
Desktop composes `download/ui/DownloadChoices.tsx`
and `DownloadWorld.tsx` inside its arrival layout. Desktop hero and navigation
links lead straight to `#download` on the installer cards, below the portal.
Mac (Apple Silicon), Windows (x64) and Linux (x64, with a separate ARM64 link)
installers are visible; Mac and Windows also offer ZIP downloads. After hydration,
`DownloadChoices` makes a local, advisory OS estimate from the browser user agent.
On desktop the matching card moves to the center and gains width, light and weight;
other installers remain usable. Unknown platforms, Android, iOS (including iPad's
Mac-like desktop user agent) and ChromeOS keep equal cards. Native HTML also keeps
all three equal, without extra libraries, network lookups or automatic downloads.
Mobile composes
only the illustrated Mini announcement and desktop availability; it does not
import installer choices. Its hero leads into the game story instead.
`/download/` provides the same native installer cards on desktop, while its mobile
layout shows only Mini's description, artwork and computer availability. Native
desktop navigation without JavaScript reaches this document's installer links.
Mobile's availability section uses its own `#mobile-download` fragment.
The arrival animal pool stays at the section edge. Installer links use
`marek-hanzal/serakki-game/releases/latest/download/` and the unversioned filenames
published by Release; GitHub resolves the latest public release. There is no
general GitHub release-page link in the player flow, no browser request to
GitHub's Releases API and no version baked into the build.

The landing's tilted Editor frame replaces its screenshot with the real standalone
Editor. Hover gently enlarges and straightens the whole frame. Its fixed desktop
viewport scales into the illustration without changing the Editor's layout.
The separate document owns its Renderer Runtime, Atom registry, memory repository,
router and application stylesheet; none of those replace the landing's runtime or
tokens. A curated project uses local artwork and real items, recipes and starting
Board placements. Authoring saves update the same canonical project and live Board.
The Music library includes two selected Serakki tracks, The Tavern At The Crossroads 2
and Open Vowels, with their original Ogg/Opus bytes and titles. The existing Editor
preview loads audio only when requested and supports playback, seeking and volume.
The demo has no automatic playlist and publishes no sound effects.
Native import, Build, MCP and filesystem capabilities are absent. Changes last for
that document lifetime; a guarded Editor exit reloads only the demo frame.

## Media

`assets/` is a candidate inbox and is never automatically published. Selected,
web-ready resources live in `public/media/`; everything in `public/` is public.
Published artwork, screenshots, portraits and demo posters use local WebP renditions.
Transparent artwork retains alpha. Illustrated landing props under
`public/media/world/` are WebP renditions of the official `game/serakki/artwork`
PNGs; the original game sources remain unchanged. Portals keep their original
1254px resolution. Large bears, camps, Gem Mine and House use 1024px; smaller
companions, cats, livestock and atmospheric props use 640px. Desktop renditions
use WebP quality 86 with lossless alpha (`cwebp -q 86 -m 6 -alpha_q 100 -exact`),
keeping fine portal detail while dropping oversized full-game PNG downloads.
The same files serve illustrations, animation predecoding and gameplay demo URLs.
Each world prop also has its existing 640px alpha-preserving WebP under
`public/media/world/mobile/`. `artwork/ui/ArtworkImage.tsx` uses native `picture`
media selection before hydration; `readMobileArtworkSourceFn` gives scene and
variant predecoding the same mobile URL. New world WebPs must include their
matching mobile rendition. The two Motion bear layers
use that same picture selection while retaining image refs and scroll opacity. Highlight illustrations are 384 px for their
190 px display size; Board textures are 512 px; Board posters are 1400 px wide.
The hero retains its source dimensions, and the starting-board screenshot is 1600 px
wide. A separate 1200 × 785 JPEG composited over the canvas color serves social
previews; icon PNGs remain native. Replaced full-size PNG/JPEG files are removed
from `public/`, with their sources retained in Git history or the official game.
The favicon ICO contains only the original 16, 32 and 48 px frames; larger icons
are separate PNGs for touch and installation surfaces.
The agent section uses the unmodified white OpenAI Blossom SVG from the
[official logo pack](https://cdn.openai.com/brand/OpenAI-Logos-2025.zip), hosted locally
and loaded lazily, linking to the ChatGPT homepage. OpenAI and ChatGPT are trademarks of OpenAI; usage follows its
[brand guidelines](https://openai.com/brand/). This identifies the discussed service,
not a partnership or endorsement. Anthropic and Gemini logos are omitted because
permission for this website has not been established.
The long gameplay sample remains the complete recording and loads on demand.
On desktop, all four short examples are interactive Boards: `board-demo/ui/BoardDemo.tsx` keeps
a prerendered poster and lazily loads `LiveBoard` automatically on near-viewport admission.
Its Reset control creates a fresh session and retries the lazy import. A Board-local
error boundary isolates import, render, startup and reported Engine/Pixi failures
from the document and other demos; unmounting releases the failed scene.
The landing page composes only the fire and tools examples into a curiosity scene. `/game/` retains all four examples and its original alternating order.
`demo-game/fx/createDemoGameFx.ts` owns a canonical in-memory Game Session and
explicit local artwork URLs. `board-demo/fx/createDemoBoardFx.ts` adds the shared Pixi scene
and local textures in one scope, released in reverse dependency order.
Restart and navigation dispose the previous Board; no save capability is installed.
`board-demo/config/campfire.json` owns the fire scenario with three-second burning
durations. `board-demo/config/tools.json` places scissors, a dirty brush and bristles
in one horizontal row. Cutting the dirty brush produces dirty scissors and a
trimmed dirty brush; fresh bristles restore the brush. `board-demo/config/water.json`
keeps the literal water-bucket-on-empty-well interaction.
`board-demo/config/animals.json` combines a beagle puppy and a fawn; interval
events, lifetimes and expiry outcomes are omitted from this website-only scenario
so the animals remain in their displayed states. Each demo has its own session
and a poster captured from its initial Board. Replaced recordings are removed. Selected
artwork in `public/media/board-demo` comes from the official game; it is public
website media and is not read by the application. `WebsiteRuntime` is the browser
execution root, independent of Electron's renderer runtime.

The `~/*` alias resolves application owners under root `src/`. The website may
reuse those owners directly; every import into `website/` from outside it is
forbidden, including type-only references and resources. Website tokens map onto
the shared scene's `--ak-*` palette at the Board host. The mini Boards omit desktop scene bindings such as Item Detail, menus and audio.

`production-demo/ui/ProductionDemo.tsx` starts the real Item Detail production
section and Engine automatically on desktop near-viewport admission. There is
no poster or manual activation gate there; the native document keeps a short loading
message until JavaScript starts the session. The landing frame grows with the
production content and has no inner scrolling container. `/game/` retains its
poster, automatic start and fixed-height scrollable production detail.
Its native poster remains readable without JavaScript. `LiveProductionDetail` composes the
application's `ItemLines` and `useItemDetailSceneController` over an independent
in-memory session, with no Pixi renderer, desktop runtime, audio or save capability.
The landing uses `production-demo/config/healing.ts`: Medicine Jar and Cotton Fabric
make a Healing Kit in three seconds, alongside a hidden `healing-unlocked` dummy
item. Its existence disables further kit crafting with a short hint. Cure's
authored Exists rule queries that persistent dummy, so consuming the
kit cannot disable the line during its own job. Its initial hint describes making
a kit and helping the bear without exposing the hidden Board. Cure consumes one
kit and publishes the canonical `job:started` event that heals the bear. Job
completion produces a hidden `healing-complete` dummy whose Exists rule disables
Cure with a short healed hint and hides the kit-crafting line through an authored
Hide rule. Restocking removes both dummy items with the session and reveals crafting.
The landing hides default-recipe stars; both healing lines are explicitly non-default.
Healing artwork uses alpha-preserving WebPs under `public/media/healing-demo`: the
large kit is 1024px, ingredient icons are 384px, and Teddy Bear reuses its world
rendition. Original game PNGs remain outside the public website output.
`production-demo/config/production.ts` retains the workshop used by `/game/` and the
Editor seed, with two manual recipes lasting three
and four seconds, a three-job queue and limited paper, wood and stone. The
shared controls load and withdraw ingredients, enqueue jobs, clear waiting jobs
and abort active work. Restocking closes the old session and creates fresh supplies.
Selected production artwork uses small local WebP images under
`public/media/production-demo`, preserving alpha and avoiding full game PNG downloads.
The production demo loads only the production UI and shared gameplay engine;
graphical Boards also start on near-viewport admission, in independent sessions.

The website has no automated tests or content checkers. The owner verifies public
content, appearance, native navigation, and media before publication.

The active website shares root Biome, Dependency Cruiser, and jscpd rules. Root
`argc dc`, `argc typecheck`, and `argc check` include the site, and root jscpd also
checks duplication across application and website source. The dedicated website
workflow follows website imports into application source under the same rules.
Changes to application source also trigger that workflow. Start generates one
recursive type registration between `_route.ts` and `router.tsx`; DC permits
only this two-file type cycle while rejecting runtime cycles and cycles through
any other owner. The authored module graph remains acyclic.
