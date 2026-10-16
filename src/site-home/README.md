# Public landing and demo documents

The root Start application owns public `/`, `/legal/license`, `/legal/terms`, `/legal/privacy`, `/login` and `/register`. [ARCHITECTURE.md](../../ARCHITECTURE.md#cloud-distribution-and-publication) owns routing, host lifetime and distribution; [DEVELOPMENT.md](../../DEVELOPMENT.md#application-builds-and-infrastructure) owns commands. The landing and legal documents admit no product runtime or graphics services.

| Owner | Contract |
| --- | --- |
| [HomePage](ui/HomePage.tsx), [Home](ui/Home.tsx) | Lazy public composition, fragment navigation and independent desktop/mobile document layouts. The 1280px boundary belongs only to the public site. |
| [Registration](../registration/ui/Registration.tsx) | Login and registration share one form instance; CSS selects its desktop/mobile placement before first paint. |
| [DesktopHome](ui/DesktopHome.tsx), [MobileHome](ui/MobileHome.tsx) | Authored product story and the placement of existing visual owners. |
| [homeProductFacts](config/homeProductFacts.ts) | Mini is free and complete, with its own content; the full game and its included Editor remain in development. Steam has no link or price until supplied by the owner. |
| [siteIdentity](../site-head/config/siteIdentity.ts), [readHomeStructuredDataFn](../site-head/fn/readHomeStructuredDataFn.ts) | Canonical document origin and build-base asset URLs for social metadata and JSON-LD. `public/sitemap.xml` lists the homepage and its CDN image. |
| [SiteShell](../site-shell/ui/SiteShell.tsx) | Landing/legal footer and legal return navigation. Product layouts do not consume this shell. |
| [prepareWebsiteFx](../site-build/fx/prepareWebsiteFx.ts) | Current authored Serakki Web inputs, exact resource references and staged public media. |

Board, production and Editor demos are iframe documents in the same build at `/board-demo`, `/production-demo` and `/editor-demo`. Each owns its document runtime and cleanup. The Editor frame uses native TanStack memory history for tool navigation; it provides temporary authoring without native filesystem, Build or MCP capabilities. Production frame communication checks exact source, origin and message identity before starting its landing animation. Public composition never mounts a demo runtime into its own document. The desktop root owns media hydration once; nested demo frames retain their dimensions through hydration and near-viewport admission, including the 744px workshop frame.

The public site preserves its existing desktop and mobile compositions. My, Game, Studio and native desktop surfaces retain fixed desktop layouts. Authored illustration titles and UIDs select prepared media; decorative animation and visit state remain in their existing scene owners. Frame lifecycle changes affect loading, cancellation and retirement, while engine decisions, save formats, Editor writes and product admission keep their own contracts.
