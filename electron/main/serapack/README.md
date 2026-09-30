# Native Serapack installations

[`ARCHITECTURE.md`](../../../ARCHITECTURE.md#electron-and-security) owns retention, cross-process coordination and renderer lifetime. This map locates the concrete owners.

| Owner | Boundary |
| --- | --- |
| [`createFilesystemSerapackCatalogFx`](createFilesystemSerapackCatalogFx.ts) | Catalog admission, current source hashes, ordered operations and pinning before IPC publication |
| [`createInstallationStorageFx`](createInstallationStorageFx.ts) | Cross-process storage lock, exact consumer leases, PID markers, bounded traversal, retirement and quarantine |
| [`installSerapackFileFx`](installSerapackFileFx.ts) | Exact content-hash reuse and streamed pending extraction publication |
| [`schema/InstallationSchema`](schema/InstallationSchema.ts) | Shared value contract for native installation records |
| [`importUserSerapackFx`](importUserSerapackFx.ts), [`removeUserSerapackFx`](removeUserSerapackFx.ts) | Original user-package mutation under its exact file lock |
| [`listSerapackFilesFx`](listSerapackFilesFx.ts), [`readSerapackFileFx`](readSerapackFileFx.ts) | Bounded source discovery and package identity/provenance admission |

[`registerSerakkiElectronIpcFx`](../registerSerakkiElectronIpcFx.ts) binds trusted renderer generations to catalog leases and starts/stops housekeeping. [`loadSerapackFx`](../../../src/serapack-catalog/fx/loadSerapackFx.ts) attaches release to the consumer Scope. [`createGameFx`](../../../src/installed-game/fx/createGameFx.ts) owns the installed Game's longer lifetime. These are behavior/lifecycle edges; the preload token is a transport identity, never a filesystem path.

Changes here can affect installed-resource availability, catalog/install admission, native teardown and reclaimable disk use. They do not change gameplay transactions, portable project schemas, save retention, Editor resource ownership, or uninstall original packages.
