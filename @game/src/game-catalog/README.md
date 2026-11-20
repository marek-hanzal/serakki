# Game directory catalog

Game reads only compiled pack.json and its flat UID-named media; Studio projects are private authoring inputs. The [Game Config contract](../game-config/README.md#compile-and-build) owns that layout. This domain owns catalog projections, external registrations, admitted configuration, and resource URL sessions.

| Owner | Responsibility |
| --- | --- |
| [createFilesystemGameDirectoryCatalogFx](fx/createFilesystemGameDirectoryCatalogFx.ts) | Admits bundled/external roots, serializes registration/removal, and captures resource paths for each client load. |
| [stageBundledGamesFx](../../../@cli/src/game-catalog/fx/stageBundledGamesFx.ts) | Publishes exact prepared packs into one newly acquired default/pack tree for the standalone CLI. |
| [gamesReadFn](serverfn/gamesReadFn.ts) | Exposes typed Start catalog operations and rejects stale client acquisitions without releasing successor sessions. |
| [createHttpGameDirectoryStorageFx](fx/createHttpGameDirectoryStorageFx.ts) | Provides the same Effect capability to the native renderer. |
| [createGameDirectoryCatalogFx](fx/createGameDirectoryCatalogFx.ts) | Owns the client catalog projection and mutation settlement. |
| [loadGameDirectoryFx](fx/loadGameDirectoryFx.ts) | Retains an admitted resource URL session in its consumer Scope. |
| [handleGameMediaFn](../resource-delivery/handler/handleGameMediaFn.ts) | Resolves admitted Game paths and delegates streaming to [serveResourceFx](../resource-delivery/fx/serveResourceFx.ts). |
| [GameDirectorySelection](service/GameDirectorySelection.ts) | Optional host directory picker, separate from catalog data transport. |

These are behavior and lifecycle edges. Catalog descriptors are projections, not another source of filesystem identity.

## Admission and registration

The standalone CLI owns `game bundle` argument admission and publication through
its own `stageBundledGamesFx`. Game owns consumption of the published slots. This behavior edge claims a new output directory,
copies only declared pack bodies and publishes their exact encoded identities.
Existing destinations reject without cleanup. Failure or interruption removes
only the output acquired by that call. Game's mise task clears its fixed generated
bundle before invoking the command. Fresh staging already verifies each copy;
there is no second verification pass. This changes content preparation and
native discovery, not authored source, pack serialization or gameplay.

Bundled `default/` designates the default slot. Additional games live under `pack/<encoded packageId>/`. Identity comes only from compiled `config.meta.id`. Full Serakki discovers additional games and external registrations. Duplicate identities within one source reject admission; a registered external directory overrides the matching bundled identity and inherits its default designation. A different game cannot become default merely by registration.

The immutable Mini build mode reads only `default/`, independently of its package ID. It does not read additional slots or the external registration file, and rejects import/removal before filesystem writes. Direct package reads therefore cannot bypass the bundled slot or select a same-ID external override. A missing default has no fallback to other content. Shared pack-schema admission remains edition-independent.

Each scan validates one compiled directory at a time. Listings retain descriptors and icon paths, while registration and removal retain identities and roots. A native load only grants URLs for the selected admitted directory. An unreadable or invalid user override leaves its admitted bundled counterpart eligible.

External registration records only root paths in `game/games/directories.json`; it copies no game files. Removing a registration preserves the selected source directory. Pack admission is independent of application edition; authored configs and catalog descriptors carry no runtime target. Compiled-config semantics and typed references use common pack admission; media bodies remain opaque until consumed.

## Resource lifetime

The backend captures resource paths for each admitted load. The consumer Scope records grant IDs without retaining the raw candidate configurations. Package audio keeps Music/SFX configuration and audio URLs after selecting the package. The backend returns HTTP `/api/media/game` URLs. Numeric resource UIDs cross the UTF-8 query boundary as canonical JSON numbers.
Package IDs, consumer IDs and resource-session grants remain opaque text. The concrete Start media route serves contained regular files with media MIME, HEAD, byte ranges, and streaming.
