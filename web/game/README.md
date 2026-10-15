# Serakki Game

`src/game-entry/{ui,fx,layer,schema,style}` owns this target entry and host
composition; `src/game-entry/ui/main.tsx` is the physical browser entry.

This browser composition runs one published installed Game using canonical
`src/installed-game`, Game Session/Tick, Pixi Board, Item Detail, audio, introduction
and Game Menu. It installs its own renderer resource owner and finite HTTP
capabilities. Opening My or Studio does not replace this document's session.

Direct entry uses `/?packageId=<encoded exact identity>`. Omit `packageId` to use
the catalog's explicit `isDefault`. My builds the query with `encodeRouteIdFn`;
Game decodes it with `decodeRouteIdFn`, preserving reserved and non-URI identities.
`newGame=true` requests a fresh game and asks for confirmation when saves exist.
The flag is consumed before accepted reset or Continue, so reload cannot repeat it.

The shared Game Menu keeps Manual save/F5, slot Load/F9, checkpoints, hard reset,
Settings and Cheats. Returning to My waits for Current save and resource disposal.
Browser termination remains best effort; successful autosaves and explicit saves
are durable through the API. Restore validates the selected snapshot before
discarding live progress. Settings and Cheats pause this exact Game until the Board
returns.

`VITE_SERAKKI_API_URL` is the finite Hono API base ending in `/api`;
`VITE_SERAKKI_MY_URL` is the My origin. The API supplies canonical catalog,
resource URLs, save bytes and preferences from shared persisted data.
It acknowledges client open/close without exclusivity; Game requests no event
stream or media grants. A current API session admits the document before the Game
runtime module is downloaded and acquired. The deferred import shares document
startup's failure and discard ownership. Expired/revoked sessions redirect to My
Login with the original query/hash; data requests stay credentialed. Public Pack media remains anonymous.
Tenancy and license/role authorization remain separate work.

`argc web-target-build dev|prod|local game` builds and typechecks this target.
This output contains only the Game client, with no bundled game content. The API
catalog identifies current public games and resolves each selected immutable
manifest from `pack.*`; media loads directly from that Pack host. The landing
has its own pack and is absent from the Game catalog. Local Game runs at
`http://127.0.0.1:4175`, with the API at `http://127.0.0.1:4177/api` and
`argc web-pack-preview` serving packs at port 4178.

See [`../README.md`](../README.md) for dependency direction and release commands.
