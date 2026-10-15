# Distribution catalog

Discovery reads current Bunny Storage contents. It never maintains a game index,
SQL projection or synchronized list. A CDN URL identifies a configured storage
source; its host spelling does not identify a channel.

| Owner | Contract |
| --- | --- |
| [PackChannelSchema](schema/PackChannelSchema.ts) | Storage `catalog.json`: application writer provenance and `premium`, `public` or `community` identity only. |
| [readPackCatalogFx](fx/readPackCatalogFx.ts) | Native S3 pagination, current-manifest admission and a fresh read projection. |
| [createStoragePackCatalogFx](fx/createStoragePackCatalogFx.ts) | Exact trusted CDN-to-storage bindings and private read-only clients. Unconfigured roots fail before I/O. |
| [readHttpPackCatalogFx](fx/readHttpPackCatalogFx.ts) | Authenticated browser request to the API, cancellation and strict response admission. |
| [PackCatalogSchema](schema/PackCatalogSchema.ts) | Returned source, channel and game cards with exact project/content identities and URLs. This is transport data, never a stored index. |

These are behavior edges; `CatalogStorageSchema` is private runtime configuration.
My consumes the public read projection. The API owns session admission and keeps
all storage keys server-side. Future consumers may use the same source reader.

The reader lists root directories using paginated `ListObjectsV2` with `/`
delimiter, then reads each `<encoded-project-id>/pack.json`. Missing current
manifests omit that directory; denied, corrupt or incompatible manifests fail the
source rather than masquerading as an empty catalog. Channel metadata is bounded
to 16 KiB and full manifests to 32 MiB, with finite requests and four concurrent
manifest reads. Exact project ID must match the canonical directory encoder.
Serakki readers admit writer major only, alongside strict current shapes.

The full current manifest owns the published game. There is one mutable
`<project>/pack.json`; no pack history or separate title/version descriptor exists.
Publication settles project-scoped `assets/<body-hash>.avif|ogg` and public covers
before making current manifests discoverable, then invalidates metadata and
removes obsolete project assets. Already acquired clients may need a refresh.
Removing a current manifest removes that game from discovery. The landing
producer uses reserved `site/<project>/pack.json`, with no root game manifest.

`catalog/` is exclusively public cover art, with flat delivered-body SHA-256 AVIF
filenames; `catalog`, `site` and `publication-receipts` are reserved channel namespaces. The shared
[cover selector](../game-pack/fn/readGamePackCoverFn.ts) prefers project Artwork and
falls back to the splash Image. Premium's Bunny edge exception exposes channel
metadata and these covers only; it grants no project media or manifest access.
The reader returns all discovered games regardless of player licenses. My groups
them into Premium / Free / Community using metadata and preserves the exact source
URL with each identity. Claims, grants and playable admission have separate owners.
My overlays separately read account license windows; this never filters or mutates
the discovered catalog and grants no gameplay access.

Native installed-directory catalog, Editor projects, game simulation and saves
retain their existing owners. The existing Game API's activated publication is
not read or mutated by this discovery path.
