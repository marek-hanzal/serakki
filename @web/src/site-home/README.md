# Public landing and demo documents


The static site serves the landing, public wiki, legal documents, and the three example documents. [architecture.md](../../../wiki/_internal/engineering/architecture.md#public-website-publication) owns routing, host lifetime and distribution; [development.md](../../../wiki/_internal/engineering/development.md#application-builds-and-infrastructure) owns commands. The landing, changelog and legal documents admit no product runtime or graphics services.

| Owner | Contract |
| --- | --- |
| [HomePage](ui/HomePage.tsx), [Home](ui/Home.tsx) | Lazy public composition, fragment navigation and independent desktop/mobile document layouts. The 1280px boundary and its viewport hook belong to Web `site-shell`; desktop apps have no responsive breakpoint. |
| [DesktopHome](ui/DesktopHome.tsx), [MobileHome](ui/MobileHome.tsx) | Authored product story and the placement of existing visual owners. |
| [serakkiIdentity](../../../@game/src/serakki-brand/constant/serakkiIdentity.ts), [siteImages](../site-head/constant/siteImages.ts), [readHomeStructuredDataFn](../site-head/fn/readHomeStructuredDataFn.ts) | Public identity owns the canonical origin, creator and contact/community links; `homeProductFacts` owns the homepage title and description. `siteImages` owns build-base image URLs for social metadata and JSON-LD. `public/sitemap.xml` lists the homepage with its public image, timeline and changelog. Root documents default to noindex; these three leaves opt into indexing. |
| [SiteHeader](../site-shell/ui/SiteHeader.tsx), [SiteFooter](../site-shell/ui/SiteFooter.tsx), [SiteShell](../site-shell/ui/SiteShell.tsx) | One prerendered header and footer for landing and legal documents, with shared logo/navigation geometry. The shell owns landing/legal composition. Product layouts do not consume these public owners. |
| [site.json](../../site.json), [Vite/Nitro config](../../vite.config.ts), [build/site.ts](../../build/site.ts) | Explicit numeric bindings and pure build-time projection from the CLI pack; Vite owns file reading, hashing and publication. Production never imports the build projection. |
| [SiteContentSchema](schema/SiteContentSchema.ts), [siteContent](constant/siteContent.ts) | Runtime admission of the injected page and demo metadata. [site-artwork](../site-artwork/fn/readWebsiteImageSourceFn.ts) reads page image URLs; [demo-game](../demo-game/fn/readDemoResourceUrlFn.ts) resolves pack resource URLs and selects demo start configuration. [boardDemoSlots](../board-demo/constant/boardDemoSlots.ts) owns public Board selection. |

The public `/timeline` page uses the same SiteShell and brand palette as the landing, with icons instead of illustrations. [`projectTimeline`](../site-timeline/constant/projectTimeline.ts) is the handwritten content owner: a newest-first list of milestones and explicitly tentative plans, using broad periods rather than exact days or relative "right now" wording. Each entry stays within two short sentences; the oldest entry records the month of the first repository commit. Completed work uses lasting milestone descriptions; the end of the hosted playtest is highlighted and Early Access remains a tentative early-December target. Entries and highlights are maintained manually. [`TimelinePage`](../site-timeline/ui/TimelinePage.tsx) renders the complete vertical timeline on the server at both desktop and mobile widths. Event kinds select consistent icons aligned with the dates and joined by a rail; mobile omits that icon column. It adds no account, product host, fetch, clock or client-only admission. The route is explicitly prerendered and linked from the public footer.

The public `/changelog` uses root [`CHANGELOG.md`](../../../CHANGELOG.md), compiled by
the same official Markdown integration as legal documents. [`ChangelogPage`](../site-changelog/ui/ChangelogPage.tsx)
supplies the only h1 and shared document typography; Markdown starts at `##` and
owns the latest updates and version highlights. The route is explicitly
prerendered, indexed and linked from the footer, with ordinary public document
transitions. The changelog owns its page frame without a Markdown download.
This adds no runtime fetch or product/account dependency; versioned
release records remain under [`changelog/`](../../../changelog/README.md).

Board, production and Studio demos are iframe documents in the same build at `/board-demo`, `/production-demo` and `/studio-demo`. Each owns its document runtime and cleanup. In `mise run dev` only, `/board-demo?board=gameplay&clockPreview=true` enables a frozen manual clock, the shared Studio time control and a live 0–180° PBR arc-tilt slider (80° default, 90° vertical) for lighting comparison; ordinary and published demos retain automatic playback and disabled cheats. The Studio frame uses native TanStack memory history for tool navigation; it provides temporary authoring without native filesystem, Build or MCP capabilities. Its seed projects each compiled visual into both original and pack roles with the same body, size and version; ordinary authored projects retain their separate originals and pack siblings. Production frame communication checks exact source, origin and message identity before starting its landing animation. Public composition never mounts a demo runtime into its own document. The desktop root owns media hydration once; nested demo frames retain their dimensions through hydration and near-viewport admission, including the 744px workshop frame.

The landing's `HomeMaking` section admits native vertical scroll chaining on each production iframe load by overriding only that document body's overscroll policy. The workshop keeps its own overflow scrolling; at its boundary, the browser continues scrolling the landing. The production component, standalone demo document, Game and Studio retain their existing scrolling contracts.

The public site preserves its existing desktop and mobile compositions. Game and Studio retain fixed desktop layouts. In Serakki Web, square illustrations are Artwork and pass through the shared Build's 512px limit; non-square illustrations are Images. `@web/site.json` selects page visuals by resource UID across both visual types. Their URLs use the pack hash and flat `<UID>.avif` paths. Gallery Item UIDs select captions, Material Artwork and scale from the pack; Board and production UIDs select exact demo definitions. Missing references reject the metadata snapshot. Titles are display text. There is no separate website rendition pipeline. Decorative animation and visit state remain in their existing scene owners. Frame lifecycle changes affect loading, cancellation and retirement, while engine decisions, save formats, Studio writes and product admission keep their own contracts.

Legal pages offer byte-for-byte downloads at `/legal/EULA.md` and `/legal/PRIVACY.md`. Same-origin download links retain the source filename.
The mise `legal` task copies those two root sources with cpy-cli. Third-party
notices are owned by the Electron distribution and have no public Web download.

Web's [Vite config](../../vite.config.ts) compiles the root EULA, Privacy, Changelog
and public wiki through `@mdx-js/rollup` with `format: "md"`, `remark-gfm` and
standard `rehype-slug` heading IDs.
The sources remain plain Markdown; embedded HTML is omitted. Imports return React
components, without a runtime parser, HTML-string boundary, frontmatter or generated
table of contents. Shared public `.site-document` typography styles their native
elements; [`LegalDocument`](../legal-document/ui/LegalDocument.tsx) owns only the page
frame, original Markdown download and contact footer. Start prerender and hydration
consume the same compiled components. Wiki consumes the compiler's `rehype-mdx-toc`
export and uses Pagefind for search. Canonical Markdown downloads
remain independent of HTML compilation. Product and edition
copy belongs to [`homeProductFacts`](constant/homeProductFacts.ts); route descriptions
belong to their route heads. Offer copy focuses on what the player receives and
can do, rather than repeating author-gives framing. The adventure invitation heading is shared
by desktop, mobile and public metadata. The agent references in [`public/llms.txt`](../../public/llms.txt)
and [`public/llms-full.txt`](../../public/llms-full.txt) are authored documents published directly by Vite;
maintain their product facts and links manually alongside homepage changes.

The shared Open Graph, Twitter and structured-data image is the authored
`social-preview` Image in Serakki Web. The mise `media` task uses sharp-cli to export an opaque
1200 × 630 PNG at `siteImages.socialImagePath`; sitemap references the same public
media. Its hero composition includes the brand and claim and carries no product
runtime or browser capture dependency during builds. The old Board screenshot is
not staged. All decorative website images enter through Serakki Web, including
static sharing artwork.

The same task exports `world-unicorn` as the Mini's 1200 × 630 JPEG with a
`#181221` background, and the configured project icon as `/media/favicon.png`
at 32 × 32. These three conversions live directly in [`mise.toml`](../../mise.toml),
after CLI pack compilation and public staging cleanup; Game image workers are used by Studio operations.

The public header is outside both deferred home compositions, so its first paint and placement do not depend on viewport hydration. Its component utilities fix the brand/navigation rows and reserve the public header height. The public tagline prioritizes interaction; the header and document title use the same action list. Marketing copy describes interactions rather than positioning either edition as an economy game.

Directional UI symbols and decorative stars use Lucide SVGs with reserved dimensions, never text glyphs or independently drawn star paths. The Mini/Serakki introduction has no navigation actions: the illustrated story continues in document order through scrolling. Its short shared comparison presents Mini and Serakki with their Steam status, including the full edition’s economy, adventure and Studio. Objects and creatures are playable participants: the interaction-first story is shared by both editions. The comparison contains no future-content promise. Desktop and mobile follow the same order: invitation, interactions, two offers, Serakki, Studio, the bear, agent collaboration, the closing invitation. Only desktop mounts the playable demo documents. Mobile shows actual Board and Studio screenshots imported as ordinary Images in Serakki Web; it explicitly labels them as computer previews.

The two curiosity Boards are independent playgrounds, not before/after states. Their captions describe the authored log/fire and pillow/puppy interactions. The main `gameplay` Board is the 6 × 4 Jáchymov story, selected from the single Serakki Web project. Its caption connects silver, town-building and thalers to the origin of the dollar's name and Serakki's nearby development; a short desktop hint suggests clicking the mountains and trying drag combinations. Mobile shares that story copy with an actual Jáchymov Board capture, labelled as a computer preview. This website example does not replace Mini's adventure. All previous illustrations and Ghost Inn Spaces remain in the same project.

Only the main `gameplay` Board starts with Simple mode enabled: while dragging, authored combination targets remain clear and unrelated items dim. Its temporary session supplies that explicit Worker preference before publishing the Game resource. Other Board demos, production and browser Studio keep their normal defaults.

Autonomous creature interactions belong to both Mini and Serakki: the shared comparison introduces this living-world identity. The detailed callout accompanies the product features separately from the Jáchymov caption, explicitly describing both products. It describes an active game, without promising progress while it is closed or adding autonomous creatures to Jáchymov or the opening demos. The compact production-chain strip belongs inside the Serakki demonstration; its shared introduction invites further discoveries without the old grain/lunch framing. Studio follows immediately and starts with the same Jáchymov scene from Serakki Web. The Serakki-only outlook follows that section and separates possible future free releases, separately purchased DLC and creator-dependent community worlds from today's included game. Mini plays only its complete adventure.

The bear's workshop stays on the open dark page background, separated from Studio's paper section by document spacing. It has no surrounding card; the actual production frame keeps its reserved dimensions. The motor-centered agent composition follows on the open dark background, introduced by a centered “One more thing…” interlude between accent rules fading toward both edges. It precedes the independent closing registration invitation on its paper stage. Mobile follows the same order and separator treatment. The bear retains scroll-driven corruption and heals only through the production demonstration's existing admitted cure signal. Public copy explains the kit/cure interaction; moving sections changes no gameplay or message-admission owner. Agent connections and tools run only with the local desktop Studio project; browser Studio and the embedded preview provide no MCP server. A user-managed tunnel may expose that local server without creating a Serakki-hosted MCP service. Playing and ordinary authoring require no agent; the connected AI belongs to an external service and is not bundled with Serakki. The personal maker introduction stays on the landing; the full existing tools/resources attribution lives at `/credits`, linked by the public footer.

The mounted page selects the shell's landing or document composition explicitly. A pending URL change must not add document spacing or remove landing content before that page leaves the screen.


[NavigationProgress](../../../@web/src/application-shell/ui/NavigationProgress.tsx) mounts once in the root document and reads only the router's foreground `status`. CSS draws the illustrative top-edge progress and completion; the fixed overlay reserves no document space. Preloads and page-local requests do not create a second loading state.

Initial landing HTML retains media-gated hydration. A client-side return has no server HTML to preserve: the route's native `beforeLoad` preloads the current viewport's native lazy composition on every entry, keeping the departing page visible until the destination is ready. Public-to-public path changes use a 160ms native view-transition crossfade with a separate stationary header; fragments, search changes and product admission do not use this transition. Account-to-account changes keep the common illustration, paper frame and footer stationary and crossfade only the named form. Account headings reserve two lines so the shared email row stays aligned between login and registration. The transition waits only for artwork intersecting the destination viewport; each image commits its decoded reveal before native capture, while offscreen images stay lazy. Public styles also opt into same-origin document transitions for ordinary anchors.

[ArtworkImage](../site-artwork/ui/ArtworkImage.tsx) reserves its native frame and reveals a source only after its complete image has decoded. A decoded image fades in over 240ms to its authored opacity; an active native page transition captures the final image and owns that fade instead. Each source replacement owns a new image element; its reveal and the transition join one native decode promise. Replacing the source or leaving the page retires any pending reveal. Image loading stays browser-owned, including cache and lazy admission; no duplicate fetch or asset cache is introduced.

Ordinary presentation lives in component Tailwind utilities. Remaining scene CSS owns paint-only gradients, masks and composite illustration poses; native page transitions and decoded-image reveals retain their CSS lifecycle. The public palette consumes the shared [brand default](../../../@game/src/serakki-brand/style/palette.css), then derives paper/accent roles in [Web tokens](../site-style/style/tokens.css). Product surfaces consume the separate [product token roles](../../../@game/src/ui/ui/tokens.css), including common radii, borders, shadows and control geometry; landing artwork geometry does not redefine those product roles.
