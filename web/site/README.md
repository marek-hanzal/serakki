# Serakki website

An English static website built with TanStack Start, React and Tailwind CSS 4.
It shares the repository dependencies and lockfile. There is no production Node
server, content API, analytics, remote font provider or external embed.
[DEVELOPMENT.md](../../DEVELOPMENT.md#website) owns commands and publication.

Account entry and the player dashboard belong to My. Its separate `/register/`
document reuses the landing's palette/type from `src/serakki-brand` and four
prepared Serakki Web illustrations, without importing website application code.
Registration and login are not public-site routes.

## Documents and composition

The public website has four native documents: `/`, `/license/`, `/terms/` and `/privacy/`.
`spa.enabled` is false. Each document has its own prerendered `index.html`, title,
description, canonical URL and social metadata. Ordinary links work without
JavaScript; unknown URLs receive a real 404. The isolated Editor frame uses TanStack memory
history within its own Start document. The former Game, Editor, Agents and
Download documents are retired. License contains the application EULA; Terms
covers hosted accounts, Serapack access and Studio; Privacy covers hosted and
desktop processing. All three legal documents remain publicly linked with
`noindex`; the sitemap lists only the homepage.

`vite.config.ts` enumerates these four documents; `public/sitemap.xml` uses the
correct sitemap namespace instead of this Start version's generated namespace.
Its checked-in `lastmod` records the date of the homepage's last significant
content, structured-data or link update. Update it alongside that change, using
the actual date; rebuilds, toolchain-only changes and cosmetic edits leave it intact.
Preparation copies this value unchanged into the published sitemap.
`src/@routes` composes domain-owned UI. `site-head/fn/readPageHeadFn.ts` owns page metadata;
`site-head/fn/readHomeStructuredDataFn.ts` describes the website, creator, free
Mini application and full game in development as native homepage JSON-LD. Product
copy and downloads come from their existing owners. Only Mini has a zero-price
offer; the full game has no offer, price or download. The homepage also declares
its `WebPage` and preferred `ImageObject`; `max-image-preview:large` permits larger
search previews. Social cards and the full game's image use a staged Board screenshot
from the native Editor, checked in at `public/media/serakki-board-social.png`.
It is metadata-only and adds no image element or download to the visible page.
Dimensions and description belong to `siteIdentity`; Mini retains the Unicorn illustration.
The sitemap includes that preferred image, rather than the decorative rendition inventory.
Page image filenames use their authored resource titles, exact UIDs.
Decorative illustrations retain empty alt text; the product character and creator
portrait describe their actual subjects.
Each homepage composition uses the visible Serakki wordmark and “Merge. Craft. Build.
Discover.” as its H1. The illustrated “What… …if?” keeps its own typography as a
div. `data-nosnippet` on native `div` and `span` elements excludes decorative
slogans, demo loading/error messages and installer license notices from search
snippets. Product descriptions, development status, discovery captions and platform
information remain available; search engines choose the actual snippet.
Neither game has invented ratings
or reviews, so software rich-result eligibility is not claimed.
`site-shell/ui/SiteShell.tsx` owns the footer and the legal documents' return link.
The landing has no top menu. Its footer links the legal pages, community and contact.
The shared footer adds “Proudly made in Karlovy Vary” beside the creator credit,
linking to the city's official English tourist website on desktop and mobile.

`home/ui/DesktopHome.tsx` owns the desktop journey:

1. A composed “What… …if?” hero and its illustrated portal. “Merge. Craft. Build. Discover.” states the core activities below the brand. Three equal plum Mini installer buttons occupy a compact paper panel at its foot, with a faint blurred Packed Tent behind them.
2. A centered “…why?” on plum, with changing cats beside it, links the download panel to the next paper scene with two compact experiments: chopping and lighting a campfire that burns for three seconds before leaving ash and an extinguished fire ring, and a puppy tearing a sewn pillow for two seconds before dropping cotton wool and two coins, with changing companions.
3. A compact illustrated chain: grain field → windmill → bakery → fresh bread basket, with short action captions and static arrows between the steps.
4. A full-game Serakki poster on warm plum with an oversized, blurred Industrial Portal across its background. A large product heading and the pink-maned unicorn rise above the unchanged 700px Board; a treasure chest, haunted castle and architect's studio illustrate the original Serakki experience, planned DLC and the included Editor. The lead accents “complete” and “further”; short descriptions explain one complex base-game world, dungeon/puzzle discoveries and free seasonal versus paid DLC. A centered “Coming to Steam” announcement with static gears and “In development” occupies the footer strip. It has no button surface, interaction or store link.
5. The canonical production panel and its scroll-reactive bear, without decorative stitches.
6. The real browser Editor and the invent → play → share flow on warm paper.
7. “You & your agent” frames a central illustrated engine and optional desktop Editor MCP tools. The create → play → inspect flow describes generating/importing artwork, authoring a world, playing it with or without the user, and inspecting actual artwork/Board screenshots before adjusting rules.
8. An illustrated closing card with a direct platform installer and two links to the other platforms.

Mini is a free, complete standalone game with its own content and a more compact
experience than the full Serakki. It can also run community worlds shared by
Editor authors, as can the full game. Mini does not include the Editor. The full
game includes one complex, author-designed world that defines the Serakki experience,
and the Editor. Small dungeons and puzzle interactions belong to that world and
offer rare materials. The full game remains in development. Further worlds and
content are planned as free seasonal DLC and paid DLC beyond the base game; do not
imply that paid DLC is included in the base purchase.
Steam is the planned store; its panel is informational until the owner supplies the
store URL. Do not invent availability, price or a store link.
The browser playground is temporary and does not provide native import,
Build, filesystem or MCP capabilities. Optional agent connections refer to the
desktop Editor. Artwork generation belongs to the connected agent's image tools;
the Editor MCP imports artwork and exposes actual artwork previews and Board screenshots.

`home/ui/Home.tsx` keeps independent desktop and mobile roots. `MobileHome.tsx`
owns an illustrated journey: Mini on a computer, playful discoveries, the
full game and Steam, the bear, the Editor and agent collaboration. Mobile has no
installer actions, live Boards, production demo or Editor iframe. It directs
visitors to download Mini on their computer. Its hero states “Merge. Craft. Build.
Discover.”; the full-game offer explains Mini's own content, the single Serakki
world, planned free seasonal and paid DLC, and the included Editor. Static gears
and “In development” accompany its centered Steam announcement without a button
surface. The optional agent section describes the same create, play and inspect
capabilities as desktop. Product facts, packed artwork and
image primitives are shared with desktop; mobile owns its composition, styles
and story state. Mobile hero props, cats and companions instantiate the canonical
painted-visit controller independently, with the same finite artwork order as
desktop. `MobileExperienceCharacter` owns another independent visit: Unicorn
becomes Leprechaun only after a decoded, painted visit and offscreen departure,
then remains until reload. `MobileBear`
owns a reversible healthy/corrupted scroll blend without desktop crafting or its
healing override. The shared 1280px
admission boundary selects the native HTML root before paint and retires the old
composition when it leaves that viewport. The desktop layout does not reflow.
The visit controller prepares its next pose only in a visible document and within
600px of the viewport, then applies it only after decoding and an offscreen check.
A distant departure retains the current pose until a near offscreen opportunity.

`home/style/home-document.css` is a native render-blocking stylesheet. Desktop
scene owners are `desktop-home.css` (Hero, Mini, production and Editor),
`desktop-playground.css` (the two experiments), `desktop-journey.css` (gallery and
full game), `desktop-agents.css` (the approved central engine/ChatGPT scene), and
`desktop-experiments.css` (closing invitation). The two small Boards tilt with
their frames; native Pixi hit testing and camera input share the transformed-canvas
coordinate mapping owned by tile rendering. `mobile-home.css` owns the
independent mobile composition. Shared colors and type live in `ui/style/tokens.css`.

The canvas plum belongs to the page; desktop sections remain transparent, with
four staggered surfaces painted above their page ornaments: warm plum for the
full game and paper for the experiments, Editor and closing invitation. Local
artwork glows fade to transparent within their own bounds, without filling
section-sized background strips.
`home/ui/PageArtwork.tsx` owns the static, blurred page ornaments. Their irregular
positions follow the complete desktop journey height, independently of section
bounds; sizes, rotations and opacity vary in `page-artwork.css`. This passive
backdrop sits below content and paper, without local clipping, input handling or
layout measurement. The document clips only its sides. The available page gutter
controls illustration size. Footer atmosphere continues with independently placed
lantern/tree artwork, fading before its upper edge and clipping only at the page end.
`home/ui/SceneEdges.tsx` keeps only the curiosity scene's changing illustrations:
crop visits in the exposed left gutter and building visits in the right edge slot.
The right illustration sits above paper and below content; the crop remains behind
paper. Their local hosts preserve the existing visit geometry and progression.

`home/ui/WorldDiscoveries.tsx` centers its native scroll track once when mounted.
Its four ordered slots select exact Item Titles `discovery-01` through
`discovery-04`; compiled descriptions, default Artwork layers and scale supply
the gallery. It starts no gameplay session.

The curiosity scene adds a campfire/firewood/lantern vignette
and small sketch marks around the existing Boards and changing companions. The
props use already packed resources, introduce no runtime, and leave Board input
exposed. The two small Boards are independent sessions;
decoration never connects them or implies cross-Board transfer.
The desktop landing has exactly three playable Boards: two small experiments and the full
game slot. The latter's CSS frame is 700 × 500px; the authored Template remains
responsible for actual grid dimensions and content. The owner will resize and fill
that Template in the Editor. The website never overrides its packed grid.
The final illustrated invitation contains a direct platform installer link and
two subtle native links to the other platforms.

## Agent-readable documents

`build/fx/writeWebsiteAgentDocumentsFx.ts` writes three UTF-8 files into the prepared
public tree on every dev/build run. Vite publishes them unchanged beside native HTML:

- `/llms.txt`: a short curated index following the [llms.txt v2 proposal](https://llmstxt.org/).
- `/index.md`: the homepage's factual text reference, with product boundaries,
  Editor/MCP context, installer alternatives and community links. It is a reference,
  not a transcription of visual slogans or the live previews.
- `/llms-full.txt`: the full homepage reference, with links to the native legal pages.

License, Terms and Privacy remain complete native HTML documents with `noindex`, readable
without JavaScript. Their separate Markdown copies are not published and their bodies are not included
in the full text reference. Search robots must remain able to see the HTML `noindex`
and the removed copies' 404 responses; `robots.txt` does not block those paths.

`site-head/fn/readPageHeadFn.ts` advertises `/llms.txt` with `rel="describedby"`
and only the homepage's Markdown version with `rel="alternate" type="text/markdown"`.
The index and references need no JavaScript, HTML conversion, API or crawler-specific
runtime. Native static paths are served directly by Bunny; there is no claim of
`Accept` content negotiation or custom HTTP headers.

`home/config/homeProductFacts.ts` owns the approved product copy for desktop,
mobile and the factual text reference. The compositions share text data, never
runtime or scroll state; each owns its presentation. `miniDownloadPlatforms`
remains the installer URL owner;
`../../EULA.md` and `../../PRIVACY.md` own the legal text shared by the website and
native distribution; `../../TERMS.md` owns the hosted-service terms, published only
on the website. Their YAML frontmatter supplies the title, dated version and
description; EULA also owns the advance download notice. Level-two Markdown headings
own the section titles. `build/fx/readLegalMarkdownDocumentFx.ts` validates metadata
and prepares section data; `build/plugin/legalMarkdownPlugin.ts` supplies imports
ending in `.md?legal` at build time. The browser receives no filesystem reader or
YAML parser. `legal/ui/LegalDocument.tsx` renders Markdown, native section anchors
and contents during pre-render, so the complete legal pages work without JavaScript.
Embedded HTML is not admitted. The agent-document build reads the same files.
`site-head/config/siteIdentity.ts` owns canonical origin, homepage metadata and
contact/community links. Additional factual context lives in the document renderer
and must change when those product boundaries change. No files are manually mirrored
under `web/site/public`.

These are public content references, not agent instructions, access permissions or
a ranking guarantee. Existing `robots.txt`, native navigation and canonical HTML
remain the crawling surface.
The internal `/editor-demo/` is not an indexed
document or a public MCP endpoint.

## Privacy Policy

`../../PRIVACY.md` is the single text owner for the native page,
covering the website, hosted accounts and applications, Mini, full game and Editor.
It distinguishes Bunny's CDN logs with IP anonymisation, Neon authentication/API/data,
account-linked licenses, projects and saves, automatic hosted diagnostics, local
desktop diagnostics and voluntary support. Essential sessions and contractual
processing are separate from optional consent. The text changes introduce no
authentication, isolation, tracking, upload or retention implementation.

The legal documents define the production account contract in present tense;
authentication implementation is separate from this documentation change.
Before production deployment, review them against the deployed
registration/acceptance flow, cross-target sessions, account isolation, entitlement
checks, protected resource delivery, email provider, provider processing locations
and actual transfer safeguards, retention/backups and account
closure/content retrieval. Publishing the documents is not evidence that these
controls have been implemented or that a user has accepted the terms.

The website's browser audit on 4 October 2026 covered fresh desktop and mobile
contexts and the Editor preview: requests stayed on the site origin, with no cookies,
local/session storage, IndexedDB, CacheStorage or service workers. Browser previews
use memory-only hosts. At the time of that audit, GitHub Pages logged visitor IPs
for security without giving the developer access; current hosting uses Bunny.

The standard menu export is owned by
[`exportDiagnosticsBundleFx.ts`](../../electron/main/diagnostics/exportDiagnosticsBundleFx.ts):
a user-chosen local ZIP containing a technical manifest, filtered support logs and
saves/backups for the last played installed game. Game project directories,
Editor projects, detailed application/MCP logs and local incident snapshots are
excluded. [`createDiagnosticLogFx.ts`](../../electron/main/diagnostics/createDiagnosticLogFx.ts)
owns the export whitelist, bounded local rotation and structured-field redaction.
Do not describe the archive as guaranteed anonymous or the local diagnostic
directory as equivalent to this filtered export. Nothing is automatically sent.

The owner uses OpenAI Codex through a personal ChatGPT Plus/Pro account for
support analysis. Only the standard diagnostic archive or relevant extracts are
provided; correspondence, contact details, sender identity and other attachments
are excluded. This developer-side use is separate from a player's optional MCP
connection. The policy names OpenAI as a recipient and describes international
processing and provider-controlled retention without promising anonymity,
EU-only storage, zero retention or exclusion from model training. On 4 October 2026,
the personal account showed Pro with model-improvement sharing enabled; the owner
chose to keep it enabled. The policy presents this as an account setting and explains
the possible additional use by OpenAI, while troubleshooting remains the owner's
purpose for receiving diagnostics. OpenAI's published data controls apply the
ChatGPT training choice to Codex tasks. The separate `Include environments` control
was not found in the current account UI, so its state remains unverified.

The owner keeps submitted diagnostic ZIPs only for issue analysis and any resulting
fix. Once that work is complete, the archive is deleted, including investigations
that produce no change. Archives are not retained for later support. Provider
copies remain subject to the applicable service's retention rules.

The native export audit on 4 October 2026 used the published Mini
`v0.5.2-dev.0` macOS arm64 installer, verified against its release SHA256.
The sampled archive contained a technical manifest, two filtered support logs
and five official-game saves, with no direct sender identity, credentials or
home-directory paths found. Filesystem-path masking also has focused regression
coverage; the native sample did not contain an error exposing such a path.
This is evidence about the sampled export, not a guarantee about every archive.

The owner confirmed Webglobe for the support mailbox. Support correspondence and
attachments are voluntary but may contain personal data. The policy describes
purpose-based retention criteria, applicable lawful grounds and rights, and
external store, community and optional agent/tunnel providers. It does not claim
to verify the owner's mail-service contract, device security or deletion practices.
Those operational obligations remain with the controller.

Privacy references checked on 4 October 2026:

- [GDPR, especially Articles 6, 12–13 and 15–21](https://eur-lex.europa.eu/legal-content/EN/TXT/HTML/?uri=CELEX:32016R0679).
- [GitHub Pages: data collection](https://docs.github.com/en/pages/getting-started-with-github-pages/what-is-github-pages) and [GitHub Privacy Statement](https://docs.github.com/en/site-policy/privacy-policies/github-general-privacy-statement).
- [Webglobe Privacy Policy](https://www.webglobe.cz/gdpr), [Discord Privacy Policy](https://discord.com/privacy) and [Steam Privacy Policy](https://store.steampowered.com/privacy_agreement/).
- [OpenAI Europe Privacy Policy](https://openai.com/policies/eu-privacy-policy/), including provider retention and international processing.
- [OpenAI data controls](https://help.openai.com/en/articles/7730893-data-controls-in-chatgpt), including the personal-account training setting for Codex tasks.
- [ÚOOÚ: complaints](https://uoou.gov.cz/verejnost/stiznost-na-spravce-nebo-zpracovatele).

## Application license

The application EULA covers Mini, the full game, its Editor and lawfully obtained
DLC. The provider is Marek Hanzal, a self-employed individual (sole trader)
registered in the Czech Trade Licensing Register (živnostenský rejstřík). The
agreement uses singular first-person wording; the owner supplied his business
identification, VAT identification, business address and legal complaint contact. The agreement uses Czech law while preserving mandatory consumer rights;
eligible paid consumer disputes with the provider may use ČOI's ADR process.
It permits inspection/debugging/decompilation, supported world authoring and
monetized screenshots, gameplay/Editor videos and streams, including the game's
music and sound effects. It restricts standalone asset distribution (including
assets captured from the running game), altered official builds, restriction
bypasses and application redistribution. Mini has no voluntary support; full-game help through email or
Discord is discretionary. Mandatory consumer remedies, required updates, lawful
backup/inspection rights, third-party licenses and authorized store features take
priority over conflicting restrictions. The repository's root `LICENSE` remains
the separate source-available license and grants no application entitlement.

Serapack remains the license term for a playable world distributed as a game
project directory. Official resources are inside validated game directories,
separately from application code, using the common compiled pack and flat media layout. Inspection permission grants no right to reuse their
protected resources in community worlds or unrelated projects; independent licenses
and mandatory rights keep their own scope. This is a product and rights boundary,
not a promise that extraction is technically impossible.

Section 6 leaves community authors in control of their original content and source
projects, recipient groups, sharing, republication, modifications and resource
licensing. Receiving a Serapack alone grants no resource-reuse rights, but its
rights holders may expressly permit extraction and reuse or supply separately
licensed source files. The overriding community restriction is sale or monetization
of Serapacks, updates or access, including disguised subscriptions and memberships.
Independent third-party service fees and existing paid communities retain the stated
exceptions; authors need not guarantee third-party pricing or publish a separate
free download. Authors cannot license official assets or third-party material they
do not own. Application redistribution and edition/entitlement requirements remain
separate from these author permissions.

The limited browser Editor and interactive Boards are free product previews within
their offered functionality. They grant no entitlement to the installed full game,
its Editor, paid content or reuse of official assets. The native License document
consumes the canonical application EULA directly.

The EULA distinguishes those public previews from hosted My, Game and Studio.
Accounts and the browser Game have no separate access fee; individual Serapacks
carry their own entitlements. Browser Studio requires a separate license without
removing the Editor included in an existing desktop full-game entitlement.
Store purchases do not imply hosted access unless their offer includes it.

The agreement is intended to accompany releases from the first public distribution.
Its version date identifies the text; publication does not establish retroactive
acceptance for previous downloads or replace an earlier accepted version.
`download/ui/DownloadLicenseNotice.tsx` puts the same advance acceptance notice and
versioned native License link beside both desktop download surfaces, including
their installer/portable alternatives. The factual homepage and `llms.txt` include
the same notice before their download links. These remain native links, without a
JavaScript gate or acceptance tracking. Mobile has no installer actions.

Mini uses a best-effort distribution flow: advance notice on the official website
and the corresponding EULA bundled in each new application distribution. There is
no first-run acceptance dialog or technical download gate. The license identifies
https://serakki.dev as the exclusive download entry point; sharing that link is
permitted, whereas presenting direct asset links or GitHub Releases as an alternative
entry point bypasses the notice. GitHub remains the authorized file-delivery host
behind the website links. New public Mini release notes point readers to the website
before the unchanged tagged changelog; existing published releases are not rewritten
by this change. Steam's custom EULA setup for the paid full game remains store
integration work.

`argc desktop-build` copies `EULA.md` and `PRIVACY.md` unchanged into
`.out/desktop/legal/`. Desktop archive/restore requires and transports both files,
and native packages carry them under their `licenses/` resources beside third-party
notices. Packaging verifies both documents' bytes as well as the staged game directories. This
supplies the license; it does not track or prove acceptance. Browsing, a footer link
or downloading without advance notice is not treated as proof of acceptance.
The Privacy Policy is informational; the download license notice is not consent
to personal-data processing.

Review checkpoint: official/community resource rights, Mini distribution and
acceptance, browser preview scope, and developer-side AI diagnostics have been
reconciled with the agreed decisions. The diagnostic audit evidence and remaining
OpenAI account checks are recorded above. The earlier website network/storage audit
is recorded above. The shared homepage copy now explicitly limits Mini to
Mini-compatible community worlds; other worlds require the full game.
The owner confirmed deletion of diagnostic ZIPs after analysis and any resulting
fix, including no-change outcomes, and chose to keep OpenAI model-improvement sharing
enabled. The unverified separate environment-sharing control is recorded above.
Steam EULA setup remains owner-side work and is not implemented by changing legal copy.

Drafting references checked on 4 October 2026:

- [Factorio terms](https://www.factorio.com/terms-of-service), as a game-license structure example; its mod permissions and broad liability wording are not adopted.
- [Directive 2009/24/EC, Articles 4–6 and 8](https://eur-lex.europa.eu/eli/dir/2009/24/oj/eng), for software rights and non-waivable exceptions.
- [ČOI: digital-content defect liability](https://coi.gov.cz/faq/e-odpovednost-podnikatele-za-vady-digitalniho-obsahu-a-sluzby/), for the distinction between voluntary help and mandatory remedies/updates.
- [Steam Subscriber Agreement](https://store.steampowered.com/subscriber_agreement/), for the separate store relationship and preserved statutory purchase rights.
- [Directive 2000/31/EC, Article 5](https://eur-lex.europa.eu/legal-content/EN/TXT/?uri=CELEX:32000L0031), for provider and VAT-identification information.
- [ČOI: consumer ADR](https://coi.gov.cz/informace-o-adr/) and [the European Commission's ADR body listing](https://consumer-redress.ec.europa.eu/list-alternative-dispute-resolution-adr-bodies/czechia-ceska-obchodni-inspekce_en), for the scope and contact of consumer dispute resolution.

These references are evidence for the text, not a guarantee of enforceability or
a substitute for qualified legal review before distribution.

## Hosted Terms of Service

`../../TERMS.md` owns the account/service agreement. It separates free accounts
and browser Game access from individual Serapack licenses (Mini is free; the full
Serakki world requires a license) and a separate browser Studio license. License
validity does not imply a subscription. It covers explicit versioned acceptance,
account security, proportionate restrictions, original-content ownership and
limited operational permissions, access expiry versus data deletion, account and
service closure, retention/retrieval, contractual changes and preserved consumer
remedies. The Privacy Policy is informational, not a blanket processing consent.
`legal/ui/TermsOfService.tsx` and `@routes/terms.tsx` publish the canonical text
through the existing legal renderer and noindex document metadata. The footer and
agent-readable references link the native page; no raw legal Markdown is published.

The terms are written as the Service agreement, without draft or future-launch
wording. Their date identifies the text, not automatic acceptance or availability.
The EULA remains the software/content permission owner, purchase terms own the
particular offer, and mandatory rights take priority over conflicting restrictions.

Drafting references checked on 15 October 2026:

- [ÚOOÚ: consent](https://uoou.gov.cz/verejnost/qa-otazky-a-odpovedi/k-vyzadovani-souhlasu) and [essential cookies](https://uoou.gov.cz/verejnost/qa-otazky-a-odpovedi/cookies).
- [EDPB: individuals' rights and transparency](https://www.edpb.europa.eu/sme/be-compliant/respect-individuals-rights_en).
- [ČOI: digital content/service changes](https://coi.gov.cz/faq/3-zmena-digitalniho-obsahu-sluzby/) and [defects, updates and complaints](https://coi.gov.cz/faq/e-odpovednost-podnikatele-za-vady-digitalniho-obsahu-a-sluzby/).
- [Neon service terms](https://neon.com/platform-terms), [Databricks subprocessors](https://www.databricks.com/legal/databricks-subprocessors) and [Bunny subprocessors](https://bunny.net/gdpr/sub-processors/), for provider roles and international-processing scope.

## Runtime and illustration lifecycle

Each root uses TanStack Start media hydration with automatic chunk extraction and
no prefetch. Static HTML contains both compositions; only the matching root becomes
interactive. [`useDesktopViewport`](../../src/ui/ui/useDesktopViewport.ts) also gates runtime mounting,
because later parent updates can hydrate a deferred boundary early. Crossing the
1280px boundary retires the old composition and its sessions and story state.

`viewport/ui/useNearViewportAdmission.ts` latches first Board, production and
Editor acquisition within 600px of the viewport. Once acquired, scrolling away
preserves sessions, jobs and edits. Unmount closes their scopes; reloading the page
starts a fresh document and interactions. There are no reset or restock controls.
A Board-local failure boundary isolates a failed scene; retry uses page reload. Boards let native
page scrolling through instead of passing wheel input to the canvas camera.

`scroll-artwork/ui/ScrollArtwork.tsx` advances only after its own artwork decodes
and is actually painted with at least a quarter visible in the active document.
Departure applies one next variant offscreen; returning must show it before another
advance. Incoming layers decode first and geometry is rechecked before swapping.
Failed decoding preserves the current image. Final variants persist until refresh.
Hero Forest Portal → Mining Portal, Camp → Gem Mine and Packed Tent → Stone Deposit have independent
visits; companions progress from Puppy/Fawn to Well Fed Beagle, then Beagle/Bio-Waste.
The full-game character starts as Unicorn and becomes Leprechaun after its first
painted visit and offscreen departure; the replacement stays until reload.
The blurred crop illustration admits visits through its exposed left gutter;
its full rotated frame still controls offscreen replacement. It repeats indefinitely, choosing
randomly from Corn, Pumpkin and Grapes after each painted visit, excluding the current crop.
The blurred right building uses the same endless offscreen replacement, choosing from
House, Vegetable Farm, Magic Forge, Food Market and Gem Mine without immediate repeats.

`home/ui/CampArtwork.tsx` starts unlit in native HTML. Local visitor time selects
day from 07:00 inclusive to 17:00 exclusive, night otherwise. A minute-scale timeout
suspends in hidden documents and rechecks on return. The night image is requested
only when needed; after decoding, it fades over the fully opaque unlit base over
0.8 seconds with ease-in-out. Returning to daytime fades only that overlay out,
so the camp never becomes translucent. Replacing it with Gem Mine retires the clock.

`download/ui/DownloadWorld.tsx` places two mirrored British Shorthairs at the page
edges beside the desktop “…why?” bridge. The fighting pair then appears just to
the right of the bridge text; the final shorn cat sits just to its left. Mobile
owns its own pair → fighting → shorn visits beside the bridge. Admission observes the primary cat's
actual frame, rather than the empty space between the initial pair. Offscreen
replacement bounds the complete band of current and incoming poses. Merely seeing
the download heading cannot advance them. No cat crosses the page or swaps while
visible; each painted visit unlocks one subsequent offscreen replacement.

`home/ui/MakingBear.tsx` layers Title-bound `animal` and `animal-corrupted`.
Desktop anchors the animal to the production panel's upper-right corner; the panel
shares the 1120px width of the surrounding content.
Motion scroll values blend corruption reversibly. A successfully started engine job
matching the `line-start` Line UID on the `line` Item blends the animal healthy; rejected input cannot
change it. The healing override persists until page reload. The normal layer remains
until the corrupted image loads. Mobile owns a separate `MobileBear` scroll blend
and Healing Kit illustration; it never mounts this desktop controller.

The space below the Hero download panel holds the standalone “…why?” bridge to the experiments.
Decorative props have no ambient movement. Footer lighting is static.

## Authored playground and media

[`game/serakki-web`](../../game/serakki-web/README.md) is the only authored game input.
The website builds its private Editor project, admits the resulting compiled pack
through `readGameDirectoryFx`, and publishes it with the same `writeHostedPackFx`
producer as hosted Game. Its current manifest
lives under `public.dev.serakki.dev/site/<project-id>/pack.json`
for dev and `public.serakki.dev` for prod; media uses `assets/<body-hash>.avif|ogg` inside that project. The reserved `site/` namespace stays outside game discovery.
[`readWebsitePlaygroundFn`](src/playground/fn/readWebsitePlaygroundFn.ts) projects only
page descriptions/Artwork, resource URLs, exact board/production bindings and pack
identity/hash/URL into `.out/website-playground/data.json`. All three Start builds use
this derived metadata for prerendered copy and native image URLs; neither embeds
the compiled gameplay config. Board, production and Editor acquisitions fetch that
manifest through `readGamePackFx` and verify its exact bytes and project identity
before creating a session or memory project. Gameplay values come from the canonical
compiler; media comes from the admitted build. Resource-library titles are
embedded in pack resource metadata during Build. Published resource sizes and content versions
describe the actual served bytes.

The illustration strip selects exactly one Item with each Title, `discovery-01`
through `discovery-04`, in that order. `playground/fn/readWebsiteDiscoveryFn.ts`
owns these slots. Each Item's Description supplies its visible caption; Artwork
and scale come from the same Item. UIDs retain the Items' runtime identities. Introduction has no binding JSON
and remains available for ordinary project Markdown.

`playground/schema/WebsiteImagesSchema.ts` owns the exact illustration roles.
Each role selects exactly one Image whose authored `Title` matches it, such as
`hero`, `marek`, `animal`, `animal-corrupted` or `world-unicorn`. Build embeds these titles in the compiled resource inventory; the website reads
that inventory. Only Images participate, so an Artwork with the same
title cannot select a page illustration. Extra Images may remain unused.
UIDs retain resource identity. The website owns layout; HTTP delivery resolves each body hash into the project's assets directory. `animal` and `animal-corrupted`
are interchangeable normal/corrupted poses.

There are no authored UID maps for boards or lines. The website names its own slots:

- Exactly one Template title per slot: `home-01`, `home-02`, `gameplay`.
  Titles select the Template; its UID remains the runtime identity.
- One production Template titled `line`, placing Item UID `line` exactly once.
  Its description and canonical Lines supply the production panel.
- Line UID `line-start` on that root Item selects the successfully started job
  that heals the bear. The displayed Line title remains ordinary player copy.

`readWebsiteTemplateFn.ts` resolves exact, unique Template names;
`readWebsiteLineBindingFn.ts` owns the one production binding.
Missing or duplicate required Image titles stop the build. Missing or ambiguous
Template names, invalid production placement/event identity or missing/ambiguous discovery Item titles produce
an exact visible diagnostic and build warning. Invalid slots start no runtime and
never silently select replacement content. Fix the named Template or Item in the
Editor, then rebuild. Changing a required Image Title changes its page binding.

Each Board and production session selects its bound Template while retaining the
full packed Item catalog. Sessions are independent. Production reuses the exact
Item Detail controls and engine commands. The browser Editor uses the same packed
config/resources in a temporary memory project, preserving the project's authored
start spaces. It requires no named `editor` Template; saves update its live Board.

`/editor-demo/` is a separate internal static document, excluded from indexing and
the public sitemap. Its own Vite/TypeScript entry, Renderer Runtime, Atom registry,
router and application stylesheet cannot replace the landing's runtime or tokens.
Its fixed desktop viewport scales into the centered illustrated frame.
`editor-demo/ui/EditorPreview.tsx` presents a centered 1120px frame at a fixed
one-degree tilt. Its size and position have no hover, resize or scroll behavior;
the preview leaves the viewport with its section.
Music playback,
seeking and volume load packed audio only on request. There is no automatic playlist.
Native Editor exit reloads only this frame; changes last for that document lifetime.

Large illustrations are Images rather than Artwork so the packer's 512px limit does
not resize them. The source project also owns the author portrait and Hero.
`writeHostedPackFx` copies the completed Build pack and every declared AVIF/Ogg
body unchanged into the project's content-addressed assets directory. There is no separate web media conversion. Board Artwork keeps its existing 512px
ceiling; Images keep their source dimensions. Landing illustrations, Boards and
the browser Editor share the same published resource URL. There are no role-specific
size variants, mobile candidates or `srcset`; CSS owns displayed dimensions.
`ArtworkImage` renders a native `img`, and offscreen variant decoding loads
that same source.
Desktop's secondary hero backdrop and camp use native lazy loading so their hidden
server-rendered root does not start those downloads on mobile; the primary portals
remain eager with high fetch priority in both compositions.
Lazy decorative `ArtworkImage` instances default to low fetch priority; an explicit
priority still wins. Native image markup remains available without JavaScript.
Both discovery compositions pass native lazy loading to the shared `ItemArtwork`,
including composite layers, so SSR does not preload their below-the-fold images.
The pack records resource UIDs, final byte sizes and hashes without storing URLs.
HTTP delivery resolves each body to `assets/<hash>.avif|ogg` inside the project;
both compositions and offscreen decoding use the same URL. Equal bodies share
that URL; a config-only change uploads no media again. Changed media creates a new
URL while retaining its UID. Hosting gives hashed media a one-year immutable
browser/CDN cache. There is one current `pack.json`; deployment removes retired
project assets and old clients may need a refresh. `build/fx/writeWebsiteMediaFx.ts` generates only the
site-specific Mini JPEG illustration, PNG icons and ICO from the Unicorn/Icon.
The social Board screenshot is copied unchanged from `web/site/public`, without a
game project or screenshot capture dependency during build. These presentation
formats and sizes never feed back into authored resources.
Website preparation builds the private project through the ordinary game builder,
then publishes that exact artifact. Build owns the same disposable Artwork cache
as desktop and Mini. Publication never re-encodes media or reserializes pack.json.

Board presentation always uses the live canonical session. A fixed frame and one
loading message reserve space until admission; no screenshot or generated poster stands
in for gameplay. Without JavaScript, the native page copy and navigation remain,
but playable Boards require JavaScript.
The public browser entry installs the renderer host and process Atom registry
before hydration. Each document uses that one `RendererRuntime` execution root;
Board and production mounts own scoped acquisitions under it. Unmount interrupts
pending acquisition and closes admitted sessions, while non-persisted `pagehide`
unmounts the document and joins renderer disposal. Canonical Game Sessions retain
their deliberate child runtimes. Native Pixi initialization joins its uncancellable
settlement before rollback can destroy the application.
Boards run in their own `/board-demo/?board=…` document using
native application styles, `Canvas`, `PlayableGameShell` and `PixiBoardSurface`.
Landing typography and color tokens cannot cascade into Game or Editor documents.
The native Game viewport fills the frame's actual width and height, preserving
the frame's aspect ratio without letterboxing or scaling the entire document.
The Board document alone scales rem-based controls against a 1120 × 720 reference
viewport, capped at native size. This web-only rule follows frame dimensions, never
Item Detail content height or the number of Lines. The shared Item Detail uses the
available modal width and height, with full-width production rows and scrolling
when content overflows; opening Default detail scrolls to its Lines. The browser
Editor retains its existing whole-document frame scaling. Website responsiveness
must never change native Game or Editor UI; adaptations stay under `web/site/`.
Board and modal stay in the same coordinate system. The native close button,
backdrop, motion, blocking and Detail lifecycle are unchanged; there is no website
Detail wrapper or close copy. Boards open native Item Detail on plain left click.
Detail focus handoff and return preserve scroll position, including the embedding
document, so opening and closing a modal do not reposition the preview.
Shift+left enqueues the effective Default Line and Ctrl+left fills its queue,
falling back to Detail when unavailable. Detail provides recipe hints and the
canonical production controls. It disables immediately on Space changes and
leaves after the Board's 360ms transition. Game demos allow gameplay controls
without starting audio playback. Each Board document and the Editor iframe own
their own renderer host in separate documents. `board-demo.vite.config.ts` and
`editor-demo.vite.config.ts` are Start builds with `/board-demo/` and `/editor-demo/`
basepaths, minimalist shells and independent native styles. Their client Scopes
acquire the host, then hydrate one Start root; discard unmounts the view before
route/Board/host disposal, while bfcache retains it. The Editor build composes
the canonical `createEditorBranchFx` and `createEditorRouteSessionFx`; there is
no nested mount or copied tool tree. Its canonical routes use memory history inside the frame; physical `/editor-demo/`
and the landing browser history stay unchanged. Reload starts a fresh demo host.
There is no Site SPA shell or fallback; public unknown paths and assets retain 404.
Prepared browser data and the independent pack tree live under
`.out/website-playground`. Hosted builds set `SERAKKI_PUBLIC_ORIGIN` and publish only
site-specific public files through Vite; pack bytes are staged separately for the
Public distribution zone. Standalone commands need no cloud: when that variable is absent,
preparation uses `http://127.0.0.1:4173/__packs` (the preview command supplies its
selected port) and copies the pack under the local public tree's `__packs` mount.
`web/site/public` retains native documents and the local OpenAI
vector logo. The logo links to ChatGPT and comes from the
[official logo pack](https://cdn.openai.com/brand/OpenAI-Logos-2025.zip), under OpenAI's
[brand guidelines](https://openai.com/brand/), without suggesting endorsement.

The Hero's download anchor targets `#download` above its installer row.
Windows, Mac and Linux retain equal columns and their native order.
`DownloadPlatformScript.tsx` sets a document-owned platform hint before paint;
CSS gives that button a quiet plum background highlight without enlarging or dimming
other choices. Without scripting all three links and their alternatives work.
Installer and alternative links are siblings; neither link is nested in the other.
The Linux tile uses a local [Simple Icons Linux SVG](https://github.com/simple-icons/simple-icons/blob/develop/icons/linux.svg),
under [CC0](https://github.com/simple-icons/simple-icons/blob/develop/LICENSE.md).
It inherits the same accent color and compact icon slot as Windows and Mac.
`download/config/miniDownloadPlatforms.ts` owns installer and alternative URLs for
both download presentations. `PrimaryDownload.tsx` closes the page with the hinted
platform's installer and only “for …” links to the other two platforms. Its native
fallback is explicitly labelled Windows, with Mac and Linux links beneath; the
render-blocking document stylesheet selects the detected platform before paint.
The closing card itself is not a link, and clicking an installer never scrolls
back to the Hero. The three platforms remain available without JavaScript.
Mac installers and closing download labels explicitly identify Apple Silicon;
there is no Intel Mac build or compatibility path.
Links use the unversioned filenames under
`marek-hanzal/serakki-game/releases/latest/download/`; there is no Releases API request,
automatic download or general GitHub release-page link in the player flow.

## Validation boundaries

The website imports exact application owners through `~/*`; the application never
imports website content. Website tests protect shared manifest admission into Game
and Editor; they do not check public copy or appearance. The owner accepts those.
Biome, TypeScript, Dependency Cruiser and jscpd remain shared source gates. DC permits only Start's generated two-file
type registration cycles between each Start build's `_route.ts` and `router.tsx`; authored runtime
cycles remain forbidden. Local `argc deploy dev|prod` builds all hosted targets,
applies Terraform, publishes static outputs to Bunny and purges their caches.
GitHub Pages and the Website publication workflow are retired; source pushes do
not publish web targets.
