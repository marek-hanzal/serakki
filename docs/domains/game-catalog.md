# Game directory catalog

Game reads only compiled pack.json and its flat UID-named media; Studio projects are private authoring inputs. The [authoring.md](../game/authoring.md#compile-and-build) owns that layout. This domain owns catalog projections, external registrations, admitted configuration, and resource URL sessions.

| Owner | Responsibility |
| --- | --- |
| [createFilesystemGameDirectoryCatalogFx](../../@game/src/game-catalog/fx/createFilesystemGameDirectoryCatalogFx.ts) | Admits bundled/external roots, serializes registration/removal, and captures resource paths for each client load. |
| [stageBundledGamesFx](../../@cli/src/game-catalog/fx/stageBundledGamesFx.ts) | Publishes exact prepared packs into one newly acquired default/pack tree for the standalone CLI. |
| [gamesReadFn](../../@game/src/game-catalog/serverfn/gamesReadFn.ts) | Typed Start catalog operations; rejects stale client acquisitions without releasing successor sessions. |
| [handleGameMediaFn](../../@game/src/resource-delivery/handler/handleGameMediaFn.ts) | Resolves admitted Game paths and delegates streaming to [serveResourceFx](../../@game/src/resource-delivery/fx/serveResourceFx.ts). |
| [GameDirectorySelection](../../@game/src/game-catalog/service/GameDirectorySelection.ts) | Required host directory picker, separate from catalog data transport. |

Catalog descriptors are projections, never another source of filesystem identity.

## Admission and registration

- Identity comes only from compiled `config.meta.id`. Duplicate identities within one source reject admission.
- Bundled `default/` is the default slot; additional bundled games live under `pack/<encoded packageId>/`. Bundled `tutorial/` holds the entry practice pack in every edition: it is admitted only by `readTutorialFx` for [player entry](game-onboarding.md), with the same pack read, version gate and resource sessions, and never becomes a catalog entry.
- A registered external directory overrides the matching bundled identity and inherits its default designation. Registration alone never makes a different game default.
- An unreadable or invalid external override leaves its bundled counterpart eligible.
- External registration records only root paths in `game/games/directories.json`. It copies no files, and removal preserves the source directory.
- Mini reads only `default/`, ignores additional slots and the registration file, and rejects import/removal before any write. A missing default has no fallback.
- Pack admission is edition-independent. Configs and descriptors carry no runtime target; media bodies stay opaque until consumed.
- The CLI's `game bundle` ([cli](cli.md)) publishes the bundled tree; this domain only admits its slots.

## Resource lifetime

- A read returns at most one directory: the backend selects the user override, else the bundled one, and grants URLs only for it, captured per load. The consumer Scope ([loadGameDirectoryFx](../../@game/src/game-catalog/fx/loadGameDirectoryFx.ts)) revalidates that one file, rejects it when its package ID or `config.meta.id` differs from the requested package before any Game exists, reports its rejection reason, and retains only its grant ID until close. Such a rejection is an ordinary failed load the player can leave, not a lifecycle fail-stop.
- Package IDs, consumer IDs and grants are opaque text. Numeric resource UIDs cross the query boundary as canonical JSON numbers.

## Changing this island

- **Pack layout or compile output:** [authoring.md](../game/authoring.md#compile-and-build), the CLI stager and filesystem catalog admission.
- **Registration or override rules:** `createFilesystemGameDirectoryCatalogFx` and its HTTP renderer capability.
- **Media delivery:** `handleGameMediaFn` and `serveResourceFx`.
- Not affected: authored source, pack serialization, gameplay and save formats.
