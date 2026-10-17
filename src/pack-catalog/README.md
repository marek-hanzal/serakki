# Distribution catalog

Discovery reads current Bunny manifests with a process-local cache of root
directories. It never maintains a game index, SQL projection or synchronized
list. A CDN URL identifies a configured storage
source; its host spelling does not identify a channel.

| Owner | Contract |
| --- | --- |
| [PackChannelSchema](schema/PackChannelSchema.ts) | Storage `catalog.json`: application writer provenance and `premium`, `public` or `community` identity only. |
| [readStoragePackPrefixesFx](fx/readStoragePackPrefixesFx.ts) | Complete native S3 pagination with a cumulative ten-second deadline. |
| [readStoragePackSourceFx](fx/readStoragePackSourceFx.ts) | Cached directory lookup and fresh channel metadata and manifests. |
| [readStorageGamePackFx](fx/readStorageGamePackFx.ts) | Bounded decoding of one trusted current manifest with its actual byte hash, shared by discovery and exact Game reads. |
| [createStoragePackCatalogFx](fx/createStoragePackCatalogFx.ts) | Exact trusted CDN-to-storage bindings, private read-only clients and one-hour successful directory caches shared by Hub projections and Game reads. Unconfigured roots fail before I/O. Exact project reads bypass listing. |
| [readHttpPackCatalogFx](fx/readHttpPackCatalogFx.ts) | Authenticated browser request to the API, cancellation and strict response admission. |
| [createMyCatalogFx](../my/fx/createMyCatalogFx.ts) | Account-bound document presentation cache over exact source URLs, using native Effect caching with five-minute successful freshness. |
| [PackCatalogSchema](schema/PackCatalogSchema.ts) | Returned source, channel and game cards with exact project/content identities and URLs. This is transport data, never a stored index. |

These are behavior edges; `CatalogStorageSchema` is private runtime configuration.
Hub consumes the public read projection. The API owns session admission and keeps
all storage keys server-side. [Cloud Game](../game-catalog/fx/createStorageGameDirectoryCatalogFx.ts) consumes
the same trusted full packs directly, without serializing or storing the Hub projection.

The reader lists root directories using paginated `ListObjectsV2` with `/`
delimiter. Effect shares one pending complete listing per configured source and
retains successful results for one hour in that API process. Failed or interrupted
listings are not retained, including partial pagination. A newly published
directory becomes discoverable after expiry or process replacement; existing
directories need no cache invalidation for releases.

Every discovery reads current `catalog.json` and each listed
`<encoded-project-id>/pack.json`. Missing current
manifests omit that directory; denied, undecodable or incompatible manifests fail the
source rather than masquerading as an empty catalog. Channel metadata is bounded
to 16 KiB and full manifests to 32 MiB, with finite requests and four concurrent
manifest reads. Exact project ID must match the canonical directory encoder.
The browser gives the complete source projection 30 seconds, including account
admission and sequential storage reads. Its Effect deadline aborts transport;
document retirement or an explicit superseding retry cancels it. Ordinary Hub
navigation reuses successful Effect-cached projections for five minutes; this browser
window is independent of the API's directory cache. Ten-second limits bound object reads
and root listing separately from the complete authenticated projection.
Private storage accepts only packs validated at build/upload before publication.
Readers decode their JSON and check writer major and canonical directory identity,
then compute the current body hash. They do not repeat full schema, semantic config
or typed resource validation. The writer owns that admission; native installed
directories and untrusted pack imports retain their own validation boundaries.

The full current manifest owns the published game. There is one mutable
`<project>/pack.json`; no pack history or separate title/version descriptor exists.
Publication settles project-scoped `assets/<body-hash>.avif|ogg` and public covers
before making current manifests discoverable, then invalidates metadata and
removes obsolete project assets. Already acquired clients may need a refresh.
Removing a current manifest removes that game from discovery. The landing
producer uses reserved `site/<project>/pack.json`, with no root game manifest.

`catalog/` is exclusively public cover art, with flat delivered-body SHA-256 AVIF
filenames; `catalog` and `site` are reserved channel namespaces. The shared
[cover selector](../game-pack/fn/readGamePackCoverFn.ts) prefers project Artwork and
falls back to the splash Image. Premium's Bunny edge exception exposes channel
metadata and these covers only; it grants no project media or manifest access.
The reader returns all discovered games regardless of player licenses. Hub joins
public and premium content to [Stripe products](../stripe/README.md) using their
explicit pack and channel identities; Stripe owns the commercial catalogue and
purchase evidence. Community discovery uses storage directly. Hub preserves the
exact source URL with each pack. Discovery grants no license or gameplay access.

Native installed-directory catalog, Editor projects, game simulation and saves
retain their existing owners. Cloud Game and Hub share trusted storage reads; neither
owns an additional catalog snapshot or activation lifecycle.
