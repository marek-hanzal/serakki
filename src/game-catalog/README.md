# Game directory catalog

Game reads only compiled pack.json and its flat UID-named media; Editor projects are private authoring inputs. [CONFIG.md](../../CONFIG.md) owns that layout. This domain owns catalog projections, external registrations, admitted configuration, and resource URL sessions.

| Owner | Responsibility |
| --- | --- |
| [createFilesystemGameDirectoryCatalogFx](filesystem/fx/createFilesystemGameDirectoryCatalogFx.ts) | Admits bundled/external roots, serializes registration/removal, and captures resource paths for each client load. |
| [GameServerFns](serverfn/GameServerFns.ts) | Exposes typed Start catalog operations and rejects stale client acquisitions without releasing successor sessions. |
| [createHttpGameDirectoryStorageFx](fx/createHttpGameDirectoryStorageFx.ts) | Provides the same Effect capability to desktop and browser clients. |
| [createGameDirectoryCatalogFx](fx/createGameDirectoryCatalogFx.ts) | Owns the client catalog projection and mutation settlement. |
| [loadGameDirectoryFx](fx/loadGameDirectoryFx.ts) | Retains an admitted resource URL session in its consumer Scope. |
| [GameMediaHandler](../resource-delivery/server/GameMediaHandler.ts) | Resolves admitted Game paths and delegates streaming to [serveResourceFx](../resource-delivery/fx/serveResourceFx.ts). |
| [GameDirectorySelection](service/GameDirectorySelection.ts) | Optional host directory picker, separate from catalog data transport. |

These are behavior and lifecycle edges. Catalog descriptors are projections, not another source of filesystem identity.

## Admission and registration

Bundled `default/` designates the default slot. Additional games live under `additional/<encoded packageId>/`. Identity comes only from compiled `config.meta.id`. Duplicate identities within one source reject admission; a registered external directory overrides the matching bundled identity and inherits its default designation. A different game cannot become default merely by registration.

External registration records only root paths in `game/games/directories.json`; it copies no game files. Removing a registration preserves the selected source directory. Runtime admission rejects Game content in Mini before load. Compiled-config semantics and typed references use common pack admission; media bodies remain opaque until consumed.

## Resource lifetime

The backend captures resource paths for each admitted load and returns HTTP `/api/media/game` URLs. Exact resource identities cross the UTF-8 query boundary as JSON strings. The concrete Start media route serves contained regular files with media MIME, HEAD, byte ranges, and streaming.

CloudLayer instead reads its activated PostgreSQL publication and returns
immutable Game CDN URLs. It creates no process-local media grants; each document
still owns its client resource Scope. [ARCHITECTURE.md](../../ARCHITECTURE.md#cloud-distribution-and-publication) owns
publication admission and the shared sandbox boundary. The explicit S3-only catalog path reads
its immutable publication without acquiring a database connection.

Each URL session belongs to one client and consumer Scope. Scope release and explicit client closure retire the captured paths. An acquisition that completes after its client generation becomes stale releases only its own returned sessions. Connection recovery rereads current state and never replays mutations.

This lifetime owns URL grants only. It does not pin, copy, update, or delete directory files. Game captures config on load; external edits do not hot-reload it. Keep the directory available and unchanged while its media are used.

Catalog, media delivery, desktop staging, and installed-session bootstrap are affected by admission changes. Save formats, gameplay compatibility, Editor revision-guarded writes, and Board lifecycle retain their own owners.
