# Serakki Game

TanStack Start owns this target's document, one hydrated React root and route
tree. `src/client.tsx` is the physical browser entry;
`src/game-entry/{ui,fx,layer,schema,config,type,style}` owns admission, installed
session presentation and host composition. The build publishes only Start's
client output, including `/_shell.html` for the CDN's application fallback.

This browser composition runs one published installed Game using canonical
`src/installed-game`, Game Session/Tick, Pixi Board, Item Detail, audio, introduction
and Game Menu. It installs its own renderer resource owner and finite HTTP
capabilities. Opening My or Studio does not replace this document's session.

Board uses `/$packageId/`, Settings `/$packageId/settings/`, and Cheats
`/$packageId/cheats/` with ordinary browser history. The introducing parent route
owns native TanStack `params.parse` / `params.stringify` with canonical
`decodeRouteIdFn` / `encodeRouteIdFn`; descendants retain the exact decoded ID.
Normal URI encoding and the shared reserved encoding preserve dotted IDs,
slashes, literal `.` / `..`, leading `~` and unpaired UTF-16 surrogates. Every
canonical application path ends in `/`, including IDs with dots.
Dotted identities use the shared reserved JSON unicode escape; canonical paths
contain no raw periods and remain eligible for document-only CDN fallback.

`/` selects the catalog's explicit `isDefault` after document admission and uses
typed Router replacement to enter that package. There is no package query reader
or compatibility route. `newGame=true` is the only entry search flag: it requests
a fresh game and asks for confirmation when saves exist. Typed relative Router
replacement removes the flag before accepted reset or Continue without changing
the matched package, child route or retained session. Reload cannot repeat it.

The shared Game Menu keeps Manual save/F5, slot Load/F9, checkpoints, hard reset,
Settings and Cheats. Returning to My waits for Current save and resource disposal.
Browser termination remains best effort; successful autosaves and explicit saves
are durable through the API. Restore validates the selected snapshot before
discarding live progress. Settings and Cheats pause this exact Game until the Board
returns. Committed Board unmount also pauses it during browser Back/Forward; only
the returned Board with a closed menu resumes it. The root session remains above
all three routes.

`VITE_SERAKKI_API_URL` is the finite Hono API base ending in `/api`;
`VITE_SERAKKI_MY_URL` is the My origin. The API supplies canonical catalog,
resource URLs, save bytes and preferences from shared persisted data.
It acknowledges client open/close without exclusivity; Game requests no event
stream or media grants. A current API session admits the document before the Game
runtime module is downloaded and acquired. Route components use React lazy imports
behind admission instead of Router-preloadable product imports. The deferred host
import shares document startup's failure and discard ownership; partial startup
settles before the same Start tree presents its failure branch. Physical browser
navigation comes from the entry. Expired/revoked sessions redirect to My Login
with the current typed URL; data requests stay credentialed. A non-persisted
pagehide unmounts Start before the host and Atom registry close; bfcache retains
all three. Browser capabilities stay outside Start loader serialization. Public
Pack media remains anonymous.
Admission retains Start's pending shell for the first hydration render even when
authentication and host acquisition have already settled; React's committed
hydration then reveals the admitted route or startup failure.
Tenancy and license/role authorization remain separate work.

`argc web-target-build dev|prod|local game` builds and typechecks this target.
This output contains only the Game client, with no bundled game content. The API
catalog identifies current public games and resolves each selected immutable
manifest from `pack.*`; media loads directly from that Pack host. The landing
has its own pack and is absent from the Game catalog. Local Game runs at
`http://127.0.0.1:4175`, with the API at `http://127.0.0.1:4177/api` and
`argc web-pack-preview` serving packs at port 4178.

See [`../README.md`](../README.md) for dependency direction and release commands.
