# Serakki website

An English, static website built with TanStack Start, React, and Tailwind CSS 4.
It shares the repository's exact dependencies and lockfile; it has no separate
package manager, font provider, analytics, embeds, CDN, or runtime API dependency.

## Commands and delivery

Run commands from the repository root through `argc`:

- `argc website:dev` starts the source development server on port 4173.
- `argc website:build` prerenders the declared documents, then typechecks the site.
- `argc website:check` runs Biome, builds/typechecks, checks dependencies, and rejects duplicate code.
- `argc website:preview` builds current source and serves only `.out/website/client`
  on http://127.0.0.1:4173/ with a plain static file server.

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

`src/@routes` composes domain-owned React surfaces under `src/<domain>/ui`.
`site-shell/ui/SiteShell.tsx` owns shared navigation and footer;
`site-head/fn/readPageHeadFn.ts` owns per-document SEO projection.
`ui/style/tokens.css` owns semantic colors, fonts, type sizes, spacing, and media
radius through Tailwind's `@theme`; `site.css` owns the fixed desktop layout.
System serif and sans-serif stacks need no font downloads. Future custom fonts
should be licensed local WOFF2 files and declared with local `@font-face` URLs.
The generated route tree is committed but excluded from formatting. The build
enumerates canonical document URLs explicitly to avoid duplicate sitemap entries
for slashless paths and fragments. The native sitemap uses the correct protocol
namespace; this Start version generates an incorrect namespace. Add each new public route to `pages` in
`vite.config.ts` and `public/sitemap.xml`.

The port retains the original English content and selected local media. Editor
Connections copy reflects authored relationships rather than claiming acquisition
estimates. Downloads link to the current GitHub release, where players select the
installer for their platform; there is no browser fetch to GitHub's Releases API.
No versioned installer filename is embedded in the static build.

## Media

`assets/` is a candidate inbox and is never automatically published. Selected,
web-ready resources live in `public/media/`; everything in `public/` is public.
The long gameplay sample remains the complete recording and loads on demand.
The first short clip is an interactive Board: `board-demo/ui/BoardDemo.tsx` keeps
a prerendered poster and lazily loads `LiveBoard` after “Try it yourself”.
`board-demo/fx/createDemoBoardFx.ts` acquires a canonical Game Session, shared
Pixi scene and local textures in one scope, released in reverse dependency order.
Restart and navigation dispose the previous Board; no save capability is installed.
`board-demo/config/campfire.json` owns the miniature authored scenario. Selected
artwork in `public/media/board-demo` comes from the official game; it is public
website media and is not read by the application. `WebsiteRuntime` is the browser
execution root, independent of Electron's renderer runtime.

The `~/*` alias resolves application owners under root `src/`. The website may
reuse those owners directly; every import into `website/` from outside it is
forbidden, including type-only references and resources. Website tokens map onto
the shared scene's `--ak-*` palette at the Board host. Desktop scene bindings such
as Item Detail, menus and audio are not loaded by this miniature.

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
