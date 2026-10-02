# Serakki website

An English, static website built with TanStack Start, React, and Tailwind CSS 4.
It shares the repository's exact dependencies and lockfile; it has no separate
package manager, font provider, analytics, external embeds, CDN, or runtime API dependency.

## Commands and delivery

[DEVELOPMENT.md](../DEVELOPMENT.md#website) owns website commands and delivery. The
manual Website workflow publishes static documents from the selected branch to
`marek-hanzal/serakki-game` Pages at https://serakki.dev/. No production Node server
or runtime content API is needed.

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
scene's right background layers the Introduction-bound `animal` and `animal-corrupted` illustrations in one fixed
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
Decorative cows, companions and flying pigs remain still, and the footer light
keeps a fixed opacity. The former ambient-motion visibility observers are removed.
Story pools keep their existing completion and admission rules; scroll-driven
artwork passage, bear corruption and viewed-visit progression remain interactive.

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
never intercepts links. Its light stays at a fixed opacity.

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
tokens. The authored web project provides packed artwork, Items, recipes and Template
placements. Authoring saves update the same canonical project and live Board.
The Music library includes two selected Serakki tracks, The Tavern At The Crossroads 2
and Open Vowels, with their original Ogg/Opus bytes and titles. The existing Editor
preview loads audio only when requested and supports playback, seeking and volume.
The demo has no automatic playlist. Its resource library follows the authored pack.
Native import, Build, MCP and filesystem capabilities are absent. Changes last for
that document lifetime; a guarded Editor exit reloads only the demo frame.

## Authored playground and media

[`game/serakki-web`](../game/serakki-web/README.md) is the only authored game input.
The website build invokes the canonical packer and extractor without changing the
application or Serapack format. `.out/website-playground/data.json` contains the
admitted packed config, packed resource catalog, project version/revision and web
placements. Both browser builds inject that document as `__WEBSITE_PLAYGROUND__`; source checks
need neither generated files nor the authored project checkout.
Only the Editor library's display titles come from the project's resource sidecars;
gameplay definitions and every visual/audio binary come from the built Serapack.
Those titles do not become a Serapack format contract.

The project's **Introduction** is a JSON object interpreted only by the website.
The build reads it from the extracted Serapack, with no separate binding files:

- `images` maps illustration roles to `{ uid, width }`. `animal` and
  `animal-corrupted` select the interchangeable normal/corrupted poses on both
  landing roots. Other roles retain their scene names. Every scene resolves its role from this object. `width` caps the desktop rendition;
  publication URLs are derived from the UID and width, never authored.
- `boards` maps positional slots `home-01`, `home-02`, `game-01` through
  `game-04`, and `editor` to Template UIDs. Slots follow their page reading order.
- `lines` binds the `home` and `game` panels to `{ boardUid, itemUid }`.
  The root Item supplies its header, artwork and complete canonical Line list.
  An optional `onStartLineUid` connects that exact owner's successfully started job
  to the panel's page reaction. On the landing this changes the animal to its
  normal pose; the configuration does not prescribe a bear or a healing recipe.

`src/playground/schema/WebsiteBindingsSchema.ts` owns this web-only contract.
Invalid JSON or missing Image roles/resources stop the build. Page rendition
paths are generated under `/media/images/<uid>-<width>.avif`; they cannot overwrite
the canonical runtime resources. Missing board/panel bindings, Templates, root
Items or event Lines produce a visible message at that exact page slot (including
the binding path and UID), plus a build warning. An invalid slot never starts a
runtime or silently falls back to another board. Fix it in Introduction or its
Template, then rebuild. Resource
UIDs stay inside the authored project; changing a library title never breaks a
binding. The ordinary game treats Introduction as Markdown, so launching this
website-specific project outside the playground will display its JSON introduction.
Adding/removing Items, rules, artwork, materials or Template placements happens in
the project, never a second web seed.
Each Board and production session selects its bound Template as the start while
retaining the complete packed Item catalog. Sessions remain independent; reset and
navigation close their scopes. Artwork references resolve against the packed catalog.
Production headers and the canonical ItemLines display the packed owner's content.
The browser Editor uses the same packed config/resources in a temporary memory
project. Native import, Build, filesystem and MCP capabilities remain absent.

Large hero illustrations are Images so the packer's 512px Artwork limit does not
resize them. Existing illustrations, the author portrait and Editor/gameplay
captures are all authored in `serakki-web`. No game images are manually maintained
in `website/public`.

`build/fx/writeWebsiteMediaFx.ts` publishes original packed AVIF and Ogg/Opus bodies
under `/media/playground`, so runtime artwork and Editor previews share the packed
resource catalog. Page illustrations use AVIF: native packed bytes when already
small enough, otherwise a bounded resize at quality 70, effort 4 and 4:4:4 chroma.
Portals retain 1254px, large scenes use 1024px, props 640px and small highlights 384px.
Each page image gets a mobile rendition capped at 640px; equal UID/width requests
share one file, including roles that use the same Image. Native `picture`
selection and animation predecoding request the same viewport rendition before and
after hydration. Alpha is retained. The separate page renditions never feed back
into authoring or the pack. Hero/Icon roles generate social JPEG, PNG icons and ICO.
The extractor and renderers run only during build; browsers do not unpack archives
or load Sharp. The complete pack is not downloaded by the landing page.

`build/fx/writeWebsitePostersFx.ts` renders initial Board posters and the starting
Board directly from packed Templates and Artwork; no stale screenshot is a gameplay
seed. The production fallback is a static overview of its authored starting Board.
A prerendered poster stays visible until the actual Board starts on near-viewport
admission. A Board-local boundary isolates runtime failures; reset retries acquisition.
The canonical Engine/Pixi scene and Item Detail production controls retain their
existing interactions and cleanup. The website has no save capability.

The two Music tracks are packed through the project playlist and the Editor loads
and plays them only on request. Resource publication follows the authored pack,
including any SFX the author chooses to add.

Generated media and data live only under `.out/website-playground`; Vite publishes
its staged `public` tree. `website/public` retains native documents, the gameplay
video and the locally hosted OpenAI vector logo. The video loads on demand. The
logo links to ChatGPT and is from the
[official logo pack](https://cdn.openai.com/brand/OpenAI-Logos-2025.zip); OpenAI and
ChatGPT are trademarks of OpenAI and usage follows its
[brand guidelines](https://openai.com/brand/), without suggesting endorsement.
`assets/` remains an unpublished candidate inbox.

The website imports exact application owners through `~/*`; the application never
imports website code or content. No application infrastructure or package format
changes are needed for this authoring flow.

The website has no automated tests or content checkers. The owner verifies public
content, appearance, native navigation, and media before publication.

The active website shares root Biome, Dependency Cruiser, and jscpd rules. Root
`argc dc`, `argc typecheck`, and `argc check` include the site, and root jscpd also
checks duplication across application and website source. The dedicated website
workflow follows website imports into application source under the same rules.
The Website workflow is manually dispatched; source pushes do not publish it. Start generates one
recursive type registration between `_route.ts` and `router.tsx`; DC permits
only this two-file type cycle while rejecting runtime cycles and cycles through
any other owner. The authored module graph remains acyclic.
