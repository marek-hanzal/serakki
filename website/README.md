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

The Website workflow validates source changes without publishing. Website Release
is a separate manual workflow: select **Run workflow → Branch** in GitHub Actions,
or run `gh workflow run website-release.yml --ref <branch>`. The workflow must exist
on the default branch for GitHub to expose its manual trigger, and the selected
branch must contain it. The build checks and prerenders the selected run's exact
commit, then publishes only `.out/website/client` into `marek-hanzal/serakki-game`
on `gh-pages`. It reuses `SERAKKI_GAME_RELEASE_TOKEN` with Contents write access to
that public repository. The push triggers its existing Pages deployment; releases
preserve the custom domain through `CNAME` and bypass Jekyll with `.nojekyll`.
Identical builds produce no new commit. Publication runs share one concurrency
group and do not cancel a running release. Game releases and source pushes never
trigger Website Release. No production Node server is needed.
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
radius through Tailwind's `@theme`; `site.css` owns the shared fixed desktop layout; `home/style/home.css` owns the landing composition.
System serif and sans-serif stacks need no font downloads. Future custom fonts
should be licensed local WOFF2 files and declared with local `@font-face` URLs.
The generated route tree is committed but excluded from formatting. The build
enumerates canonical document URLs explicitly to avoid duplicate sitemap entries
for slashless paths and fragments. The native sitemap uses the correct protocol
namespace; this Start version generates an incorrect namespace. Add each new public route to `pages` in
`vite.config.ts` and `public/sitemap.xml`.

The landing page is a single illustrated “What if?” journey owned by `home/ui/Home.tsx`
and `home/style/home.css`: a portal invitation, playable experiments, production,
Editor authoring and an invitation to play. Its chrome overrides are scoped to
`body:has(.home)`; the other documents retain their own layouts. Decorative motion
uses optional native view timelines and no hidden-on-entry content. The production
scene's right background layers Teddy Bear and Corrupted Faith Bear in one fixed
frame. `home/ui/MakingBear.tsx` binds their complementary opacity to Motion scroll
values: normal when the frame enters the lower viewport, corrupted as it passes
toward the top. Scrolling back reverses the blend; it never queues or awaits viewing.
A successfully started Cure job crossfades the bear healthy and overrides scroll
until page refresh or Restock & restart. `Home` owns the healed state; restarting
the demo clears it and blends the live scroll contribution back in over 0.8 seconds.
The normal bear remains until the corrupted image loads, including without JavaScript.
The experiment scene stops wheel propagation to the canonical canvas camera,
without preventing the browser’s default scroll; `/game/` keeps its camera zoom.
No scroll position is rewritten. `scroll-artwork/ui/ScrollArtwork.tsx` observes
landmarks and illustration visibility without scroll listeners. Each place declares
its own landmark-to-asset rules. Landmark entries enqueue changes in order;
consecutive identical targets are ignored. Each applied image stays until at least
a quarter of its frame has been visible in the active document after painting and
any crossfade. Later events remain queued until that acknowledgement. Images decode
before replacement; failed loads preserve the current illustration. The companions
become Well Fed Beagle on reaching the Editor heading, and remain that way on return.
At the same landmark, the hero's Forest Portal becomes Mining Portal, Lit Base Camp
becomes Gem Mine, and Amethyst Cow becomes Pickaxe. Each illustration owns its own
queue and viewing acknowledgement.
Their fixed frame preserves layout; offscreen swaps are immediate and visible swaps
crossfade. The original illustration remains in native documents without JavaScript.
Without timeline support, artwork stays in its composed position. There is no video
on the landing page.

`home/ui/EdgeEasterEgg.tsx` owns shared visibility admission and image decoding for
the small section-edge scenes, without changing document layout. Once half of an edge is
visible and that scene's images have decoded, its sequence starts once and continues offscreen.
`WolfChase` uses the existing 90 px bottom padding of the Editor section. Once the edge is
visible and all three images have decoded, Wolf chases Sheep from the left edge over four seconds.
Sheep runs at constant speed while Wolf closes the gap, matching its speed at contact.
At four seconds the blur starts while both coast to a smooth stop over two more seconds.
Both blur out and Well Fed Wolf resolves from the blur, idles for about three
seconds, crossfades back to Wolf, turns and walks back off the left edge. This runs once per document
lifetime and completes even offscreen, leaving the edge clear. Its visibility admission and concrete
CSS sequence remain local; future edge scenes can be composed here.

`home/ui/GhostPumpkin.tsx` uses the production section's existing 65 px bottom padding.
Its admission viewport excludes the bottom 20% of the screen, so the scene starts
after its edge has moved clearly into view. This inset follows viewport height,
including resize; the other edge scenes retain their original admission.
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
1.8 seconds. The shared edge admission keeps this a single sequence per document.

`site-shell/ui/SiteShell.tsx` places the landing's maker note, credits and footer
links in one continuous footer region with a single background. They use low-opacity warm and pink lighting,
a blurred Lantern and tree at the outer edges, and a few soft light specks.
Decoration is absolutely positioned, leaves the content layout unchanged and
never intercepts links. Only the ambient light slowly varies in opacity.

The dedicated pages retain their English content and selected local media. Editor
Connections copy reflects authored relationships rather than claiming acquisition
estimates. Downloads link to the current GitHub release, where players select the
installer for their platform; there is no browser fetch to GitHub's Releases API.
No versioned installer filename is embedded in the static build.

The landing's tilted Editor frame replaces its screenshot with the real standalone
Editor. Hover gently enlarges and straightens the whole frame. Its fixed desktop
viewport scales into the illustration without changing the Editor's layout.
The separate document owns its Renderer Runtime, Atom registry, memory repository,
router and application stylesheet; none of those replace the landing's runtime or
tokens. A curated project uses local artwork and real items, recipes and starting
Board placements. Authoring saves update the same canonical project and live Board.
Native import, Build, MCP and filesystem capabilities are absent. Changes last for
that document lifetime; a guarded Editor exit reloads only the demo frame.

## Media

`assets/` is a candidate inbox and is never automatically published. Selected,
web-ready resources live in `public/media/`; everything in `public/` is public.
Published artwork, screenshots, portraits and demo posters use local WebP renditions.
Transparent artwork retains alpha. Full-resolution illustrated landing props under
`public/media/world/` are copied from the official game artwork: Forest Portal,
Tree, Lit Base Camp, Amethyst Cow, Workshop Portal, House - Tier 1 and Homeland
Portal, plus Sunflower, Amethyst and Beagle Puppy With Fawn for the illustrated
experiment scene. Decorative artwork never receives pointer input. These PNG
assets also include Well Fed Beagle, Mining Portal, Gem Mine, Pickaxe, Teddy Bear
and Corrupted Faith Bear, Wolf, Sheep, Well Fed Wolf, Flying Pig, Ghost, Lit Carved
Pumpkin, Jack O Lantern, Bear, Beehive and Bear Chased By Bees; companion
and hero variants are byte-for-byte copies of their `game/serakki/artwork` PNGs.
Size optimization is deferred until the design settles. Highlight illustrations are 384 px for their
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
All four short examples are interactive Boards: `board-demo/ui/BoardDemo.tsx` keeps
a prerendered poster and lazily loads `LiveBoard` automatically after hydration.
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
section and Engine automatically after hydration on the landing page. There is
no poster or activation gate there; the native document keeps a short loading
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
Healing artwork uses original
game PNGs under `public/media/healing-demo` and the existing Teddy Bear image.
`production-demo/config/production.ts` retains the workshop used by `/game/` and the
Editor seed, with two manual recipes lasting three
and four seconds, a three-job queue and limited paper, wood and stone. The
shared controls load and withdraw ingredients, enqueue jobs, clear waiting jobs
and abort active work. Restocking closes the old session and creates fresh supplies.
Selected production artwork uses small local WebP images under
`public/media/production-demo`, preserving alpha and avoiding full game PNG downloads.
The production demo loads only the production UI and shared gameplay engine;
graphical Boards also start automatically after hydration, in independent sessions.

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
