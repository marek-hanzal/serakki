# Public landing and demo documents

The root Start application owns public `/`, `/credits`, `/legal/license`, `/legal/terms`, `/legal/privacy`, `/login`, `/register` and their dedicated outcome documents. [ARCHITECTURE.md](../../ARCHITECTURE.md#cloud-distribution-and-publication) owns routing, host lifetime and distribution; [DEVELOPMENT.md](../../DEVELOPMENT.md#application-builds-and-infrastructure) owns commands. The landing and legal documents admit no product runtime or graphics services.

| Owner | Contract |
| --- | --- |
| [HomePage](ui/HomePage.tsx), [Home](ui/Home.tsx) | Lazy public composition, fragment navigation and independent desktop/mobile document layouts. The 1280px boundary belongs only to the public site. |
| [Registration](../registration/ui/Registration.tsx) | Login, registration and their outcomes share one stable paper frame; CSS selects its desktop/mobile placement before first paint. |
| [DesktopHome](ui/DesktopHome.tsx), [MobileHome](ui/MobileHome.tsx) | Authored product story and the placement of existing visual owners. |
| [homeProductFacts](config/homeProductFacts.ts) | The landing offer retains `/my/mini/claim` through account registration and welcome. Mini is a complete welcome adventure to claim at no cost. Serakki release copy derives from [configuredOffers](../stripe/config/configuredOffers.ts): development says Coming soon independently of pricing, Early Access retains purchasing with its label, and released retains ordinary purchase language. Missing or inactive products and unpriced purchasable stages say unavailable. The landing offers no installers. Existing protected desktop downloads remain in the My zone. Steam has no link or price until supplied by the owner. |
| [siteIdentity](../site-head/config/siteIdentity.ts), [readHomeStructuredDataFn](../site-head/fn/readHomeStructuredDataFn.ts) | Canonical document origin and build-base asset URLs for social metadata and JSON-LD. `public/sitemap.xml` lists the homepage with its CDN image, login and registration. Root documents default to noindex; only these three leaves opt into indexing. |
| [SiteHeader](../site-shell/ui/SiteHeader.tsx), [SiteFooter](../site-shell/ui/SiteFooter.tsx), [SiteShell](../site-shell/ui/SiteShell.tsx) | One server-rendered header and footer for landing, legal and account documents, with shared logo/navigation geometry. The shell owns landing/legal composition. Product layouts do not consume these public owners. |
| [prepareWebsiteFx](../site-build/fx/prepareWebsiteFx.ts) | Current authored Serakki Web inputs, exact resource references and staged public media. |

Board, production and Editor demos are iframe documents in the same build at `/board-demo`, `/production-demo` and `/editor-demo`. Each owns its document runtime and cleanup. The Editor frame uses native TanStack memory history for tool navigation; it provides temporary authoring without native filesystem, Build or MCP capabilities. Production frame communication checks exact source, origin and message identity before starting its landing animation. Public composition never mounts a demo runtime into its own document. The desktop root owns media hydration once; nested demo frames retain their dimensions through hydration and near-viewport admission, including the 744px workshop frame.

The public site preserves its existing desktop and mobile compositions. Hub, Game, Studio and native desktop surfaces retain fixed desktop layouts. In Serakki Web, square illustrations are Artwork and pass through the shared Build's 512px limit; non-square illustrations are Images. Exact titles select page roles across both visual resource types, and UIDs resolve through the published pack's ordinary resource URLs. There is no separate website rendition pipeline. Decorative animation and visit state remain in their existing scene owners. Frame lifecycle changes affect loading, cancellation and retirement, while engine decisions, save formats, Editor writes and product admission keep their own contracts.

Login and registration forms keep their geometry while requests are pending. Each send, expired link, request failure and registration completion has a dedicated route and CTA; URL queries carry the validated email and return destination, never a code or authentication token. Native Better Auth verifies the one-time token before Serakki admits its live session. Registration settles the verified account before following that destination.

Registration checks the native email identity joined to settled `user_terms` and its Stripe binding before requesting a link. Only a completed account produces `/register/exists`, with sign-in and different-email actions; an unfinished identity may retry confirmation. Database and provider failures retain the unavailable outcome. Login checks the native email identity before sending a code. A missing account enters `/register/unknown` with the validated email and admitted return destination; it sends no mail and never enters code entry. This document reuses the registration form with its own two-line heading and identical geometry; ordinary registration keeps its existing copy. The editable email prefill is admitted after neutral prerender hydration without replacing an existing draft. Terms still require the player's explicit agreement before registration.

Legal pages link to unchanged source copies at `/legal/EULA.md`, `/legal/TERMS.md` and `/legal/PRIVACY.md`. Website preparation copies these canonical files byte-for-byte; same-origin native download links retain the source filename.

The generic `.md?html` build loader compiles repository Markdown through
[`readMarkdownHtmlFx`](../application-build/fx/readMarkdownHtmlFx.ts), retaining
embedded-HTML exclusion, safe URLs and stable heading anchors. Imports return only
HTML strings: authored headings and dates live in the Markdown, without frontmatter,
section objects or a generated table of contents. Shared public `.site-document`
typography styles the native HTML; [`LegalDocument`](../legal-document/ui/LegalDocument.tsx)
only owns the page frame, original Markdown download and contact footer. Start
prerender and hydration consume the same compiled HTML. Canonical Markdown downloads
remain independent of HTML compilation. Product and account invitation
copy belongs to [`homeProductFacts`](config/homeProductFacts.ts); route descriptions
belong to their route heads. Offer copy focuses on what the player receives and
can do, rather than repeating author-gives framing. The adventure invitation heading is shared
by desktop, mobile, public metadata and generated Markdown.

Website media preparation also publishes the OTP mail's decorative
[Portal](../authentication-mail/constant/AuthMailArtwork.ts) as a transparent PNG.
It derives from its authored Serakki Web role; email clients may omit the
background without affecting content or layout.

The shared Open Graph, Twitter and structured-data image is the authored
`social-preview` Image in Serakki Web. Website preparation exports it as an opaque
1200 × 630 PNG at `siteIdentity.socialImagePath`; sitemap references the same public
media. Its hero composition includes the brand and claim and carries no product
runtime or browser capture dependency during builds. The old Board screenshot is
not staged. All decorative website images enter through Serakki Web, including
static sharing artwork.

`/register`, `/login` and their code-entry documents prerender neutral HTML,
served directly by Bunny even with search parameters. Hydration admits only the
email and return destination through the native search schema. OTP stays in the
form and POST body. Public documents acquire no account or product runtime;
request and verification ServerFns own Auth work. No provider callback or
pre-hydration error handoff remains.

The landing’s repeated registration actions enter `/register?return=%2Fmy%2Fmini%2Fclaim`; its adjacent sign-in links retain the same Mini intent. Account verification and settlement still pass through the existing welcome page, whose Continue action opens Mini's claim directly. Generic header registration continues to default to My Games. Account creation grants no paid licence and does not claim Mini automatically; the player explicitly accepts the welcome gift on its claim page. Mini and Serakki have separate entries, and Serakki opens only after purchase. Configured release stage controls new-purchase presentation, never existing purchased access. Public copy promises these two offers, not a free catalogue of playable games or worlds; it does not market the account as Serakki Hub. Desktop and mobile keep the existing illustrated scenes and scroll-triggered character behavior. Public metadata, structured data and generated Markdown consume the same configured stage and account offer and contain no installer links. The landing replaces the welcome mail; registration sends only its verification code and completes the account without follow-up delivery. Legal documents remain on the public legal pages and their raw downloads.

The public header is outside both deferred home compositions, so its first paint and placement do not depend on viewport hydration. Its component utilities fix the brand/navigation rows and reserve the account/legal header height. Return-link hydration changes destinations without replacing the header or form. The public tagline prioritizes interaction; the header, document title and generated text use the same action list. Marketing copy describes interactions rather than positioning either edition as a merge game.

Directional UI symbols and decorative stars use Lucide SVGs with reserved dimensions, never text glyphs or independently drawn star paths. The same `Sparkle` icon accompanies public and My branding and account artwork. The shared landing registration action owns its route, return destination and raised brand presentation; it creates no account or product runtime. The Mini/Serakki introduction has no navigation actions: the illustrated story continues in document order through scrolling. Its short shared comparison presents today's complete Mini gift and separately purchased Serakki, including its economy, adventure and Studio. Objects and creatures are playable participants: the interaction-first story is shared by both editions. The comparison contains no future-content promise. Desktop and mobile follow the same order: invitation, interactions, two offers, Serakki, Studio, the bear, optional agent tools, final invitation. Only desktop mounts the playable demo documents. Mobile shows actual Board and Studio screenshots imported as ordinary Images in Serakki Web; it explicitly labels them as computer previews.

The two curiosity Boards are independent playgrounds, not before/after states. Their captions describe the authored log/fire and pillow/puppy interactions. Autonomous creature interactions belong to both Mini and Serakki: the shared comparison introduces this living-world identity. The detailed callout belongs with the large Serakki gameplay Board and its mobile preview, explicitly describing both products, not the opening playgrounds. It describes an active game, without promising progress while it is closed or adding autonomous behavior to the opening demos. The compact production-chain strip belongs inside the Serakki demonstration. Studio follows immediately, with its real Editor preview visually leading the authoring section. The Serakki-only outlook follows that section and separates possible future free releases, separately purchased DLC and creator-dependent community worlds from today's included game. Mini plays only its complete adventure.

The bear has its own plum panel, visually separate from the motor-centered agent section. The bear retains scroll-driven corruption and heals only through the production demonstration's existing admitted cure signal. Public copy explains the kit/cure interaction; moving sections changes no gameplay or message-admission owner. Agent tools remain optional desktop Studio capabilities; playing and ordinary authoring require no agent, and connected external tools/services are separate. The personal maker introduction stays on the landing; the full existing tools/resources attribution lives at `/credits`, linked by the public footer.

The mounted page selects the shell's landing or document composition explicitly. A pending URL change must not add document spacing or remove landing content before that page leaves the screen.

[NavigationProgress](../application-shell/ui/NavigationProgress.tsx) mounts once in the root document and reads only the router's foreground `status`. CSS draws the illustrative top-edge progress and completion; the fixed overlay reserves no document space. Preloads and page-local requests do not create a second loading state.

Initial landing HTML retains media-gated hydration. A client-side return has no server HTML to preserve: the route's native `beforeLoad` preloads the current viewport's native lazy composition on every entry, keeping the departing page visible until the destination is ready. Public-to-public path changes use a 160ms native view-transition crossfade with a separate stationary header; fragments, search changes and product admission do not use this transition. Account-to-account changes keep the common illustration, paper frame and footer stationary and crossfade only the named form. Account headings reserve two lines so the shared email row stays aligned between login and registration. The transition waits only for artwork intersecting the destination viewport; each image commits its decoded reveal before native capture, while offscreen images stay lazy. Public styles also opt into same-origin document transitions for ordinary anchors.

[ArtworkImage](../site-artwork/ui/ArtworkImage.tsx) reserves its native frame and reveals a source only after its complete image has decoded. A decoded image fades in over 240ms to its authored opacity; an active native page transition captures the final image and owns that fade instead. Each source replacement owns a new image element; its reveal and the transition join one native decode promise. Replacing the source or leaving the page retires any pending reveal. Image loading stays browser-owned, including cache and lazy admission; no duplicate fetch or asset cache is introduced.

Ordinary presentation lives in component Tailwind utilities. Remaining scene CSS owns paint-only gradients, masks and composite illustration poses; native page transitions and decoded-image reveals retain their CSS lifecycle. The public palette consumes the shared [brand default](../serakki-brand/style/palette.css), then derives paper/accent roles in [brand tokens](../serakki-brand/style/tokens.css). Product surfaces consume the separate [product token roles](../ui/ui/tokens.css), including common radii, borders, shadows and control geometry; landing artwork geometry does not redefine those product roles.
