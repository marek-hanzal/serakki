# Game directory catalog

Game reads only compiled pack.json and its flat UID-named media; Studio projects are private authoring inputs. [CONFIG.md](../../wiki/_internal/engine/config.md) owns that layout. This domain owns catalog projections, external registrations, admitted configuration, and resource URL sessions.

| Owner | Responsibility |
| --- | --- |
| [createFilesystemGameDirectoryCatalogFx](fx/createFilesystemGameDirectoryCatalogFx.ts) | Admits bundled/external roots, serializes registration/removal, and captures resource paths for each client load. |
| [createStorageGameDirectoryCatalogFx](fx/createStorageGameDirectoryCatalogFx.ts) | Reads fresh trusted S3 packs for cloud Game and rejects cross-source identity ambiguity. |
| [gamesReadFn](serverfn/gamesReadFn.ts) | Exposes typed Start catalog operations and rejects stale client acquisitions without releasing successor sessions. |
| [createHttpGameDirectoryStorageFx](fx/createHttpGameDirectoryStorageFx.ts) | Provides the same Effect capability to desktop and browser clients. |
| [createGameDirectoryCatalogFx](fx/createGameDirectoryCatalogFx.ts) | Owns the client catalog projection and mutation settlement. |
| [loadGameDirectoryFx](fx/loadGameDirectoryFx.ts) | Retains an admitted resource URL session in its consumer Scope. |
| [handleGameMediaFn](../resource-delivery/handler/handleGameMediaFn.ts) | Resolves admitted Game paths and delegates streaming to [serveResourceFx](../resource-delivery/fx/serveResourceFx.ts). |
| [GameDirectorySelection](service/GameDirectorySelection.ts) | Optional host directory picker, separate from catalog data transport. |

These are behavior and lifecycle edges. Catalog descriptors are projections, not another source of filesystem identity.

## Admission and registration

Bundled `default/` designates the default slot. Additional games live under `additional/<encoded packageId>/`. Identity comes only from compiled `config.meta.id`. Full Serakki discovers additional games and external registrations. Duplicate identities within one source reject admission; a registered external directory overrides the matching bundled identity and inherits its default designation. A different game cannot become default merely by registration.

The immutable Mini build mode reads only `default/`, independently of its package ID. It does not read additional slots or the external registration file, and rejects import/removal before filesystem writes. Direct package reads therefore cannot bypass the bundled slot or select a same-ID external override. A missing default has no fallback to other content. Shared pack-schema admission remains edition-independent.

External registration records only root paths in `game/games/directories.json`; it copies no game files. Removing a registration preserves the selected source directory. Pack admission is independent of application edition; authored configs and catalog descriptors carry no runtime target. Compiled-config semantics and typed references use common pack admission; media bodies remain opaque until consumed.

## Resource lifetime

The backend captures resource paths for each admitted load and returns HTTP `/api/media/game` URLs. Exact resource identities cross the UTF-8 query boundary as JSON strings. The concrete Start media route serves contained regular files with media MIME, HEAD, byte ranges, and streaming.

CloudLayer binds each Game capability to the admitted account. Every read/list/renewal reads current SQL entitlements before protected work, with no Stripe request. Mini requires `mini` and `serapack-mini` for its exact public-origin/`serakki-mini` pair. Other official packs require `serakki` plus `serapack-<projectId>`; community packs require `serakki`. Discovery filters authorized canonical prefixes before reading manifests. Renewal verifies the same content Feature for its exact Premium directory without loading the manifest. Missing grants fail closed; any source Product can grant the required Feature. Cloud descriptors designate no default; Hub supplies the selected package identity. Native filesystem catalogs and download delivery retain their owners.

CloudLayer reads current packs through private read-only storage bindings. The
explicit [Hub snapshot refresh](../pack-catalog/README.md) shares that reader with
separate write bindings. Hub
reads only the resulting public cards; Game never acquires a resource from that
snapshot. Every Game operation reads
fresh manifests. An explicit package read checks only its canonical manifest
path across configured sources; unrelated games and discovery metadata cannot
block it and bypasses directory caching. Full discovery reuses successful root
directory listings for one hour per configured source and API process, while
channel metadata and manifests remain fresh. New directories wait for expiry;
manifest updates and removals in known directories are visible on the next read.
There is no PostgreSQL
game catalog, embedded build candidate,
activation endpoint or synchronized index. Build/upload validates packs before
publication into private storage. Server reads decode those trusted packs, check
writer major and canonical encoded project identity, then derive the descriptor,
actual byte hash and contained immutable media URLs. They do not repeat full schema,
semantic config or resource-reference validation. Premium manifest reads use private
S3 credentials rather than an anonymous request to its protected CDN.
For the explicitly configured Premium origin, acquisition returns one exact project
[Bunny directory grant](../resource-delivery/schema/BunnyDirectoryAccessSchema.ts)
separately from the canonical resource URL inventory. The manifest filename,
content hash and media identities stay fixed for that loaded Game. Hub snapshots
and published packs never contain temporary grants. Missing signing configuration
rejects protected acquisition.

[createGameMediaAccessFx](fx/createGameMediaAccessFx.ts) owns one shared directory-access capability per account document, including catalog icons.
[createGameMediaUrlsFx](fx/createGameMediaUrlsFx.ts) retains stable
[MediaUrl](../resource-delivery/type/MediaUrl.ts) values. DOM images, Pixi textures
and native audio resolve their transport URL at the actual load boundary through
[useMediaUrlFx](../resource-delivery/fx/useMediaUrlFx.ts). They share the same
[signed-access owner](../signed-access/README.md) as direct S3 save operations.
Warm reads and playback do not call Neon. Near expiry, concurrent consumers join
one authenticated renewal for the exact canonical Premium project directory.
Renewal signs that directory without reading a manifest or replacing the accepted
configuration, hash or media inventory. Public, Community and native resources
remain ordinary URLs.

A deferred image or native audio Range failure can outlive the initial URL
handoff. The read capability then renews and retries with a later grant. Audio
rebinding preserves its current position and current play/pause intent;
replacement and disposal cancel old acquisition and listeners. Neither gameplay
Tick nor autosave owns renewal, and no background signing timer runs.

Cloud entry always supplies the selected project ID; no runtime default selection
or Mini fallback exists. The current Game API identifies games by project ID, so
an identity present in several configured sources rejects admission rather than
choosing one by scan order. Each loaded Game retains its client resource Scope; release retires its media consumers without retiring the document-wide grant used by other consumers.
Each URL session belongs to one client and consumer Scope. Scope release and explicit client closure retire the captured paths. An acquisition that completes after its client generation becomes stale releases only its own returned sessions. Connection recovery rereads current state and never replays mutations.

After successful explicit cloud acquisition, [`gamesReadFn`](serverfn/gamesReadFn.ts)
records the admitted account and canonical absolute `/my/game/<packageId>/board`
URL through [`recordUserDownloadFx`](../user-download/fx/recordUserDownloadFx.ts).
The server derives the origin from its configured application origin and encodes
the exact package identity with the route's serialization. No browser-provided URL,
query or fragment enters the record. The existing `(user, url)` constraint retains
the first request and DB timestamp, just like desktop issuance. Repeated reads
still require current content admission; a failed evidence write returns no pack.
Discovery, missing or forbidden packages, resource renewals and native reads make
no browser-download record. This records content acquisition, not successful
Game initialization, elapsed play or a completed transfer.

This lifetime owns URL grants only. It does not pin, copy, update, or delete directory files. Game captures config on load; external edits do not hot-reload it. Keep the directory available and unchanged while its media are used.

Catalog, media delivery, desktop staging, and installed-session bootstrap are affected by admission changes. Save formats, gameplay compatibility, Studio revision-guarded writes, and Board lifecycle retain their own owners.
