# Public website

[`@web`](../../@web/README.md) owns the public Vite/TanStack Start site: landing, timeline, changelog, legal documents, public wiki and three demo documents. [architecture.md](../engineering/architecture.md#public-website-publication) owns routing, host lifetime and distribution; [`@web/mise.toml`](../../@web/mise.toml) owns tasks. The landing story, copy and section order live in the `site-home` components and [`homeProductFacts`](../../@web/src/site-home/constant/homeProductFacts.ts).

## Non-obvious owners

| Concern | Owner |
| --- | --- |
| Canonical origin, creator and community links | [serakkiIdentity](../../@game/src/serakki-brand/constant/serakkiIdentity.ts) (Game) |
| Demo UID bindings and build-time projection from the CLI pack | [site.json](../../@web/site.json), [build/site.ts](../../@web/build/site.ts), [Vite/Nitro config](../../@web/vite.config.ts) |
| Runtime admission of injected page and demo metadata | [SiteContentSchema](../../@web/src/site-home/schema/SiteContentSchema.ts) |
| Desktop/mobile selection (1280px boundary) | `site-shell` via [Home](../../@web/src/site-home/ui/Home.tsx) |
| The only foreground loading indicator, driven by router `status` | [NavigationProgress](../../@web/src/application-shell/ui/NavigationProgress.tsx) |
| Shared Studio and Game sources | Web aliases `~`, `~studio`, `~web` (Vitest `~test`); never their bundler configuration |

## Sources and publication

- Canonical inputs stay with their owners: modules, `wiki/`, [`project/serakki-web`](../../project/serakki-web/README.md) and the root legal/changelog documents. TypeScript registers only Web's generated route tree.
- The demo pack is compiled by the native CLI and mounted unchanged under `/__packs/site/<pack SHA-256>/`, so a changed pack gets a new URL namespace.
- `site.json` selects visuals, captions and demo definitions by UID (update it when UIDs change, not titles); a missing reference rejects the metadata snapshot. Production code never imports `build/`.
- Every website visual comes from the Serakki Web project through the shared Build: square illustrations are Artwork (512px pack limit), others are Images. Social preview, Mini share image and favicon are exported from the CLI pack; builds never capture the product runtime.
- Root Markdown and the wiki compile through `@mdx-js/rollup` with no runtime parser or embedded HTML. Legal downloads and published `wiki/**/*.md` are byte-for-byte copies; relative wiki links map to routes only when rendered, and Pagefind indexes only rendered `.wiki-document` content.
- `public/llms.txt`, `llms-full.txt`, `robots.txt`, `sitemap.xml` and `wiki/llms.txt` are authored by hand; update their facts and links with homepage or wiki path changes.
- `SERAKKI_APP_ORIGIN` selects the public origin; [infra](../../infra/README.md) sets it and publishes the static build. Prerendered timestamps may change between builds.

## Runtime invariants

- Landing, timeline, changelog and legal documents admit no product runtime, graphics service, account, fetch or clock.
- Board, production and Studio demos are separate iframe documents (`/board-demo`, `/production-demo`, `/studio-demo`), each owning its runtime and cleanup; public composition never mounts a demo runtime. Only desktop mounts them; mobile shows ordinary Images labelled as computer previews.
- Production frame messages are admitted only after checking exact source, origin and message identity.
- The Studio demo mounts Studio's own `$projectId` route files through [`__virtual.ts`](../../@web/src/@routes/_app/__virtual.ts) at Studio's IDs (`/_app/studio/...`), so neither route generator rewrites them. Web owns only the pathless [`_app`](../../@web/src/@routes/_app.tsx) host that activates the memory project, the `/studio` host and the entry redirects. [`getRouter`](../../@web/src/router.tsx) gives that document a memory history entered at `/studio-demo`, so the browser URL stays on the public entry.
- Browser Studio provides temporary authoring without native filesystem, Build or MCP, exposing only supported workspaces. Unpatched TanStack Router can leave rejected navigation promises pending there, an accepted limitation.
- Engine-backed demos and tests use Web's WASM build ([engine](engine.md#wasm-reactor)).
- Product surfaces consume [product tokens](../../@game/src/primitive/ui/tokens.css); the public palette derives from the [brand default](../../@game/src/serakki-brand/style/palette.css) in [Web tokens](../../@web/src/site-style/style/tokens.css) and never redefines product roles.
- The public header sits outside the deferred home compositions, so its first paint never depends on hydration. A pending URL change never adds document spacing or removes landing content before that page leaves the screen.
- Image loading stays browser-owned; no duplicate fetch or asset cache exists.
- Game and Studio keep fixed desktop layouts; only the public site has separate desktop and mobile compositions.

## Impact

Likely affected: public routes, prerender and hydration, demo frame lifecycle, website media exports, social metadata, wiki publication; a change to Studio's `$projectId` route files also changes Web's generated route tree. Not affected: engine decisions, save formats, Studio writes, product admission and the Game/Studio layouts.
