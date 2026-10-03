# Serakki website

An English static website built with TanStack Start, React and Tailwind CSS 4.
It shares the repository dependencies and lockfile. There is no production Node
server, content API, analytics, remote font provider or external embed.
[DEVELOPMENT.md](../DEVELOPMENT.md#website) owns commands and publication.

## Documents and composition

The public website has three native documents: `/`, `/license/` and `/privacy/`.
`spa.enabled` is false. Each document has its own prerendered `index.html`, title,
description, canonical URL and social metadata. Ordinary links work without
JavaScript; unknown URLs receive a real 404. The former Game, Editor, Agents and
Download documents are retired. License and Privacy currently contain explicit
placeholders and are excluded from indexing until their public text is prepared.

`vite.config.ts` enumerates these three documents; `public/sitemap.xml` uses the
correct sitemap namespace instead of this Start version's generated namespace.
`src/@routes` composes domain-owned UI. `site-head/fn/readPageHeadFn.ts` owns SEO;
`site-shell/ui/SiteShell.tsx` owns the footer and the legal documents' return link.
The landing has no top menu. Its footer links the legal pages, community and contact.

`home/ui/DesktopHome.tsx` owns the desktop journey:

1. The illustrated hero and a direct anchor to the installer cards.
2. A shared play island: a dominant first Board, a smaller second attempt, changing companions and the Bear/Beehive pool.
3. A compact native gallery of farming, crafting, food and trade illustrations.
4. Serakki Mini, the cat progression and all three desktop installer choices.
5. The full Serakki Experience and a full-width gameplay Board.
6. An authored production panel at the standard content width, with a scroll-reactive animal at its upper-right corner and Ghost/Pumpkin.
7. The real browser Editor, the authoring flow and Wolf/Sheep.
8. The agent's create → play → inspect loop, two further playable experiments, then the maker note.

Mini is a free standalone player with a compact experience based on Serakki. It
can run community worlds made for Mini; it does not include the Editor. The full
game includes the original author-designed Serakki Experience and the Editor.
The full game remains in development. Do not invent availability, price or a store
link. The browser playground is temporary and does not provide native import,
Build, filesystem or MCP capabilities. Agent connections refer to the desktop Editor.

`home/ui/Home.tsx` keeps independent desktop and mobile roots. Desktop is the current
design pass; mobile retains its illustrated reading order and shorter copy while
its later redesign is pending. Below 1280px there are no application Boards,
production panels, Editor frames or installer choices. Mobile announces desktop
availability. Each root has its own fragment targets; mobile uses `mobile-` prefixes.

`home/style/home-document.css` is a native render-blocking stylesheet assembled
from the two scoped layouts and shared illustration styles. It selects the correct
root before first paint and gives images their frames before deferred JavaScript
loads. `desktop-home.css` owns existing illustrated scenes; `desktop-playground.css`
owns the first play island composed by `home/ui/PlayInvitation.tsx`. Only its
decorative backdrop tilts; both live canvas frames stay upright so pointer coordinates
remain exact. `desktop-journey.css`
owns the discovery gallery and full-game section; `desktop-experiments.css` owns
the final two playable paper strips. Their backings and copy tilt independently of
the upright live canvas frames. `desktop-agents.css`
owns the static MCP scene: an authored quill and paper invitation exchange ideas
with the ChatGPT logo around an authored gear mechanism. The agent can author, play
and inspect the result. It adds no runtime, automatic motion or expanding panels. `mobile-home.css`
owns mobile layout. `ui/style/site.css` owns shared document and runtime presentation;
`tokens.css` owns semantic colors, fonts, sizes and spacing. System fonts need no downloads.

`home/ui/WorldDiscoveries.tsx` centers its native scroll track once when mounted.
The clipped illustrations on either side invite exploration without a carousel,
repeated cards or navigation copy. Large portals belong to one semantic scene each:
Hero, Mini, the full game and Editor alternate right/left/right/left.
The discovery strip reads its ordered Item UIDs from Introduction. Each packed Item
supplies the title, complete default Artwork composition and authored scale; it adds
no gameplay session. Changing those Items or the list changes the next website build.

`home/ui/FurtherExperiments.tsx` stacks two reserved-height strips. Each ribbon
enters once from the opposite page edge when its strip reaches the viewport;
the Board fades in after the ribbon settles and its live session is ready.
CSS reads the existing Board phase and diagnostic markers instead of mirroring
runtime readiness. Scrolling back preserves both the reveal and the played state.
Without scripting or relational CSS selectors, both strips and reserved Board frames
remain visible. Motion changes only transform and opacity, never document layout. The closing
illustrated invitation is one native `#download` link: its headline, download face
and artwork all return to the Mini platform choices.

## Runtime and illustration lifecycle

Each root uses TanStack Start media hydration with automatic chunk extraction and
no prefetch. Static HTML contains both compositions; only the matching root becomes
interactive. `viewport/ui/useDesktopViewport.ts` also gates runtime mounting,
because later parent updates can hydrate a deferred boundary early. Crossing the
1280px boundary retires the old composition and its sessions and story state.

`viewport/ui/useNearViewportAdmission.ts` latches first Board, production and
Editor acquisition within 600px of the viewport. Once acquired, scrolling away
preserves sessions, jobs and edits. Reset and navigation close their scopes. A
Board-local failure boundary allows reset to retry acquisition. Boards let native
page scrolling through instead of passing wheel input to the canvas camera.

`scroll-artwork/ui/ScrollArtwork.tsx` advances only after its own artwork decodes
and is actually painted with at least a quarter visible in the active document.
Departure applies one next variant offscreen; returning must show it before another
advance. Incoming layers decode first and geometry is rechecked before swapping.
Failed decoding preserves the current image. Final variants persist until refresh.
Hero Forest Portal → Mining Portal, Camp → Gem Mine and Cow → Pickaxe have independent
visits; companions progress from Puppy/Fawn to Well Fed Beagle, then Beagle/Bio-Waste.

`home/ui/CampArtwork.tsx` starts unlit in native HTML. Local visitor time selects
day from 07:00 inclusive to 17:00 exclusive, night otherwise. A minute-scale timeout
suspends in hidden documents and rechecks on return. The night image is requested
only when needed; after decoding, it fades over the fully opaque unlit base over
0.8 seconds with ease-in-out. Returning to daytime fades only that overlay out,
so the camp never becomes translucent. Replacing it with Gem Mine retires the clock.

`download/ui/DownloadWorld.tsx` progresses two mirrored British Shorthairs to the
fighting pose, then the shorn cat midway down the portal path. Admission observes
the current cats; offscreen replacement bounds both current and incoming cat poses,
not the whole portal. Merely seeing the portal cannot advance them.

`home/ui/MakingBear.tsx` layers Introduction-bound `animal` and `animal-corrupted`.
Desktop anchors the animal to the production panel's upper-right corner; the panel
shares the 1120px width of the surrounding content.
Motion scroll values blend corruption reversibly. A successfully started engine job
matching `lines.home.onStartLineUid` blends the animal healthy; rejected input cannot
change it. Restart clears that override over 0.8 seconds. The normal layer remains
until the corrupted image loads. Mobile retains scroll blending without crafting.

`home/ui/EdgeEasterEggPool.tsx` selects one complete cassette randomly per admitted
visit. `homeAnimationPools.ts` declares curiosity/Bear-Beehive, making/Ghost-Pumpkin,
authoring/Wolf-Sheep and arrival/Livestock. Each scene owns its entire story and
completion signal. Admission requires half the row inside the middle 60% of the
active viewport, after image decoding and a fresh geometry check. Story scenes
finish offscreen, never overlap, then unmount; leaving and returning rearms the row.
Livestock repeats while any of its row remains visible, and unmounts immediately
offscreen or in a hidden tab. Its animals have individual sizes, speeds and directions.
Failed decoding skips that visit. Decorative props have no ambient movement.
Optional native view timelines move selected illustrations with scroll; without
support they remain in their composed positions. Footer lighting is static.

## Authored playground and media

[`game/serakki-web`](../game/serakki-web/README.md) is the only authored game input.
The website builds and extracts its Serapack using canonical application owners;
it does not change the application or package format. The admitted config, resource
catalog, version/revision and web bindings become `.out/website-playground/data.json`,
injected into both browser builds. The landing never downloads or unpacks the archive.
Only resource-library display titles come from project sidecars. All gameplay
values and every visual/audio binary come from the built Serapack.

The project's **Introduction** holds the web-only JSON contract:

- `images`: named illustration roles → Image UIDs. The website owns rendition
  limits and layout; publication URLs derive from UID and the role's web limit. `animal` and
  `animal-corrupted` are interchangeable normal/corrupted poses.
- `boards`: slots `home-01` through `home-04`, `gameplay` and `editor` → Template UIDs.
- `discoveries`: ordered Item UIDs for the horizontal illustration strip. Item titles
  are the labels; Artwork layers and scale come from the same packed definitions.
- `lines.home`: `{ boardUid, itemUid, onStartLineUid? }`. The Template places exactly
  one root Item, whose description supplies the panel heading alongside its artwork
  and canonical Lines. The Item title stays in the Editor. The optional event Line
  connects the owner's started job to the animal reaction.

`playground/schema/WebsiteBindingsSchema.ts` owns this contract. Invalid JSON or
missing Image roles/resources stop the build. Missing discovery Items, Board/panel references,
Templates, root Items or event Lines produce a visible diagnostic at that exact
slot, including its path and UID, plus a build warning. Invalid slots start no
runtime and never fall back silently. Fix Introduction or its Template and rebuild.
Library title changes do not affect placement. The ordinary game treats Introduction
as Markdown, so this website-specific project displays its JSON when opened as a game.

Each Board and production session selects its bound Template while retaining the
full packed Item catalog. Sessions are independent. Production reuses the exact
Item Detail controls and engine commands. The browser Editor uses the same packed
config/resources in a temporary memory project; saves update its live Board.

`/editor-demo/` is a separate internal static document, excluded from indexing and
the public sitemap. Its own Vite/TypeScript entry, Renderer Runtime, Atom registry,
router and application stylesheet cannot replace the landing's runtime or tokens.
Its fixed desktop viewport scales into the centered illustrated frame.
`editor-demo/ui/EditorPreview.tsx` presents a centered 1120px frame at a fixed
two-degree tilt. Its size and position have no hover, resize or scroll behavior;
the preview leaves the viewport with its section.
Music playback,
seeking and volume load packed audio only on request. There is no automatic playlist.
Native Editor exit reloads only this frame; changes last for that document lifetime.

Large illustrations are Images rather than Artwork so the packer's 512px limit does
not resize them. The source project also owns the author portrait and Hero.
`artwork/config/websiteImageWidths.ts` owns the role-specific publication limits shared
by preparation and page URL selection; Introduction contains no sizing values.
`build/fx/writeWebsiteMediaFx.ts` publishes original packed AVIF and Ogg/Opus under
`/media/playground`. Page images use original AVIF bytes when small enough, otherwise
bounded quality-70, effort-4, 4:4:4 renditions with alpha. Portals retain 1254px,
large scenes use 1024px, props 640px and highlights 384px. Native picture selection
uses mobile renditions capped at 640px; equal UID/width requests share files. The
separate renditions never feed back into authoring or runtime resources. Hero/Icon
roles generate social JPEG, PNG icons and ICO. Sharp runs only at build time.

Board presentation always uses the live canonical session. A fixed frame and one
loading message reserve space until admission; no screenshot or generated poster stands
in for gameplay. Without JavaScript, the native page copy and navigation remain,
but playable Boards require JavaScript.
Generated data/media live only under `.out/website-playground`; Vite publishes the
staged public tree. `website/public` retains native documents and the local OpenAI
vector logo. The logo links to ChatGPT and comes from the
[official logo pack](https://cdn.openai.com/brand/OpenAI-Logos-2025.zip), under OpenAI's
[brand guidelines](https://openai.com/brand/), without suggesting endorsement.

Desktop download anchors target the Mini heading at `#download`, before the
installer cards. Windows, Mac and Linux keep the same order and equal layout frames
from native HTML through hydration. `download/ui/DownloadPlatformScript.tsx` sets a
document-owned platform hint in the head before paint; React does not mirror it.
CSS enlarges the matching card and gently dims the others, restoring their opacity
on hover. Only visual transforms change; OS detection never reshuffles the layout.
Without scripting or a recognized platform, all three choices remain equally visible.
All alternatives remain available.
Each card is a flat paper invitation rotated together with its contents. Its face
links to the installer, with a faint download arrow; the alternative is a separate
sibling link above that face, never nested inside it. Native HTML keeps three equal cards.
Links use the unversioned filenames under
`marek-hanzal/serakki-game/releases/latest/download/`; there is no Releases API request,
automatic download or general GitHub release-page link in the player flow.

## Validation boundaries

The website imports exact application owners through `~/*`; the application never
imports website content. The website has no automated tests or content checkers.
The owner accepts public copy and appearance. Biome, TypeScript, Dependency Cruiser
and jscpd remain shared source gates. DC permits only Start's generated two-file
type registration cycle between `_route.ts` and `router.tsx`; authored runtime
cycles remain forbidden. The manual Website workflow checks the selected branch
and publishes only `.out/website/client` to Pages; source pushes do not publish it.
