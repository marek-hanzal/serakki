# Distribution catalog

Terraform, explicit maintenance refresh and cloud Game read current Bunny manifests with a process-local
cache of root directories. Hub reads the explicitly published public snapshot;
there is no SQL projection or background synchronization. A CDN URL identifies a configured storage
source; its host spelling does not identify a channel.

| Owner | Contract |
| --- | --- |
| [PackChannelSchema](schema/PackChannelSchema.ts) | Storage `catalog.json`: application writer provenance and `premium`, `public` or `community` identity only. |
| [readStoragePackPrefixesFx](fx/readStoragePackPrefixesFx.ts) | Complete native S3 pagination with a cumulative ten-second deadline. |
| [readStoragePackSourceFx](fx/readStoragePackSourceFx.ts) | Cached directory lookup and fresh channel metadata and manifests. |
| [readStorageGamePackFx](fx/readStorageGamePackFx.ts) | Bounded decoding of one trusted current manifest with its actual byte hash, shared by discovery and exact Game reads. |
| [createStoragePackCatalogFx](fx/createStoragePackCatalogFx.ts) | Exact trusted CDN-to-storage bindings, private read-only clients and one-hour successful directory caches shared by Hub projections and Game reads. Unconfigured roots fail before I/O. Exact project reads bypass listing. |
| [readHttpPackCatalogFx](fx/readHttpPackCatalogFx.ts) | Credential-free browser read of `catalog/games.json`, bounded cancellation and exact-source DTO admission. |
| [writePackCatalogArtifactFx](fx/writePackCatalogArtifactFx.ts) | Deployment-only read admission and deterministic local artifact; no cloud writes. |
| [refreshStoragePackCatalogFx](fx/refreshStoragePackCatalogFx.ts) | Fresh per-call reads admit all configured sources before direct S3 snapshot publication. |
| [purgePackCatalogFx](fx/purgePackCatalogFx.ts) | CLI-only account authority purges exact published snapshot URLs after uploads settle. |
| [consumePackCatalogRefreshLimitFx](fx/consumePackCatalogRefreshLimitFx.ts) | One persisted anonymous request budget across all API instances: one attempt per five minutes. |
| [catalog/refresh](../@routes/api/catalog/refresh.ts) | Open POST with its own global refresh budget; no session, role or request-selected sources. |
| [createMyCatalogFx](../my/fx/createMyCatalogFx.ts) | Account-bound document presentation cache over exact source URLs, using native Effect caching with five-minute successful freshness. |
| [PackCatalogSchema](schema/PackCatalogSchema.ts) | Returned source, channel and game cards with exact project/content identities and URLs. This is public discovery data, never gameplay or entitlement authority. |
| [assertUnpublishedProjectIdFx](../project-authoring/fx/assertUnpublishedProjectIdFx.ts) | Cloud authoring checks every configured public snapshot before creating a private project; published IDs are unavailable independently of player licenses. |

These are behavior edges; `CatalogStorageSchema` is private runtime configuration.
Hub consumes the public snapshot directly from each configured CDN root. The
refresh command and rate-limited API publication use separate private write bindings;
Game retains its read-only keys and live session admission. [Cloud Game](../game-catalog/fx/createStorageGameDirectoryCatalogFx.ts) consumes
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
The browser bounds each static JSON read, including its body, to twenty seconds.
Ordinary Hub navigation reuses successful document projections for five minutes;
explicit refresh or document retirement invalidates that cache. Source identity
must match the requested CDN root. No account cookie or authenticated fetch is
sent to these public files.

Terraform's [game-catalog graph](../../infra/app/game-catalog.tf) reads each
actual storage channel after its managed manifests settle. The reader includes
all current packs, including Community content outside the compiler inputs, and
admits the expected channel before writing a disposable local card artifact.
Producer/schema and API artifact revisions keep code changes in these inputs.
Titles sort by code point with exact project ID as the tie-break, independent of
listing order and host locale. All three admissions precede any S3 Sync upload;
exact native retryable purges precede application HTML. Failed reads, uploads or
purges fail deployment. Stable bytes/configuration and no remote drift request no
writes or purges. No manual post-deploy refresh is required.

`argc game-catalog-refresh <workspace>` remains an explicit maintenance operation
for out-of-band pack publication/removal. It reads all sources before any upload,
then requests exact URL purges. Failures exit; rerun the command. `POST /api/catalog/refresh` exposes the same fresh publication operation
without account admission. It accepts no source, account or storage configuration
from the request. One atomic PostgreSQL UPSERT in the existing pre-auth `auth.rate`
table admits one global attempt per five minutes across callers and API instances.
The fixed `catalog/refresh` key allocates only one reusable row; IP headers and
cookies cannot select another budget. Rejected requests return429 with
`Retry-After: 300` before Bunny reads or writes and never extend the window.
Publication failure or caller cancellation still consumes the admitted window.
Unavailable limit persistence returns503 without publication. The direct operator
CLI remains outside this public endpoint budget.

Terraform supplies `SERAKKI_CATALOG_PUBLICATION_STORAGE` only to the API runtime.
These write bindings exclude private user storage; the separate Game configuration
remains read-only. The API publishes without purge and receives no Bunny management
key. Terraform and the maintenance CLI perform exact purges after uploads. Failure stops the request;
rerun it. There is no automatic retry, rollback or background refresh. JSON uses
five-minute edge and one-minute browser freshness; an open Hub also retains its
existing five-minute document cache. Neither publication nor purge invalidates
those browser/document caches. Premium exposes only this DTO and
public covers, never private manifests or media.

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
Removing a current manifest removes that game on the next deployment or explicit maintenance refresh. The landing
producer uses reserved `site/<project>/pack.json`, with no root game manifest.

`catalog/` owns public cover art with flat delivered-body SHA-256 AVIF
filenames and the explicitly published `games.json` card projection; `catalog` and `site` are reserved channel namespaces. The shared
[cover selector](../game-pack/fn/readGamePackCoverFn.ts) prefers project Artwork and
falls back to the splash Image. Premium's Bunny edge exception exposes channel
metadata and these covers only; it grants no project media or manifest access.
The reader returns all discovered games regardless of player licenses. Hub joins
public and premium content to [Stripe products](../stripe/README.md) using their
explicit pack and channel identities; Stripe owns the commercial catalogue and
purchase evidence. Community discovery uses its published snapshot. Hub preserves the
exact source URL with each pack. Discovery grants no license or gameplay access.

Cloud authoring reads those snapshots anew for creation and rejects unavailable
sources. Publication must recheck identity collisions independently.
Native installed-directory catalog, Studio
projects, game simulation and saves retain their existing owners.
Cloud Game and explicit refresh share trusted storage reads. The Hub snapshot
grants neither acquisition nor an activation lifecycle.
