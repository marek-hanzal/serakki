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

The Website workflow validates development branches and uploads only the built
client directory to GitHub Pages on main (or a manual main run). No production
Node server is needed. The site targets the official domain https://serakki.dev/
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
uses CSS only, with optional native view timelines and no hidden-on-entry content.
The experiment scene stops wheel propagation to the canonical canvas camera,
without preventing the browser’s default scroll; `/game/` keeps its camera zoom.
No scroll position is read or rewritten. Without timeline support,
artwork stays in its composed position. There is no video on the landing page.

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
candidates deliberately defer size optimization until the design
settles. Highlight illustrations are 384 px for their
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
a prerendered poster and lazily loads `LiveBoard` after “Try it yourself”.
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
`production-demo/config/production.ts` defines three manual recipes lasting three,
four and five seconds, a three-job queue and limited paper, wood and stone. The
shared controls load and withdraw ingredients, enqueue jobs, clear waiting jobs
and abort active work. Restocking closes the old session and creates fresh supplies.
Selected production artwork uses small local WebP images under
`public/media/production-demo`, preserving alpha and avoiding full game PNG downloads.
The production demo loads only the production UI and shared gameplay engine;
graphical Boards remain behind their explicit start controls.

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
