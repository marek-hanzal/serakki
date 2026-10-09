# Native Serapack installations

[`ARCHITECTURE.md`](../../../ARCHITECTURE.md#electron-and-security) owns retention, cross-process coordination and renderer lifetime. This map locates the concrete owners. These operations install and play Game/Mini packages; they never reconstruct Editor source projects or resource libraries.

| Owner | Boundary |
| --- | --- |
| [`createFilesystemSerapackCatalogFx`](createFilesystemSerapackCatalogFx.ts) | Catalog admission, current source hashes, ordered operations and pinning before IPC publication |
| [`createInstallationStorageFx`](createInstallationStorageFx.ts) | Cross-process storage lock, exact consumer leases, PID markers, bounded traversal, retirement and quarantine |
| [`installSerapackFileFx`](installSerapackFileFx.ts) | Exact content-hash reuse and streamed pending extraction publication |
| [`schema/InstallationSchema`](schema/InstallationSchema.ts) | Shared value contract for native installation records |
| [`importUserSerapackFx`](importUserSerapackFx.ts), [`removeUserSerapackFx`](removeUserSerapackFx.ts) | Archive-only user import after config admission, and removal under its exact file lock |
| [`resolveSerapackFileFx`](resolveSerapackFileFx.ts), [`listSerapackFilesFx`](listSerapackFilesFx.ts), [`readSerapackFileFx`](readSerapackFileFx.ts) | Bounded source discovery and package identity/provenance admission |

[`registerSerakkiElectronIpcFx`](../registerSerakkiElectronIpcFx.ts) binds trusted renderer generations to catalog leases and starts/stops housekeeping. [`loadSerapackFx`](../../../src/serapack-catalog/fx/loadSerapackFx.ts) attaches release to the consumer Scope. [`createGameFx`](../../../src/installed-game/fx/createGameFx.ts) owns the installed Game's longer lifetime. These are behavior/lifecycle edges; the preload token is a transport identity, never a filesystem path.

Changes here can affect installed-resource availability, catalog/install admission, native teardown and reclaimable disk use. They do not change gameplay transactions, portable project schemas, save retention, Editor resource ownership, or uninstall original packages.

Import and first extraction share [`admitSerapackFileFx`](../../../src/serapack-admission/fx/admitSerapackFileFx.ts) for archive/config/semantic admission. Each manifest resource requires its source sidecar metadata; extraction and installation records preserve it for both first and cached loads. Media bodies remain opaque; import never materializes them, and extraction copies raw ranges without image/audio validation. CLI and Editor resource imports own media admission; Build trusts those bytes and only resizes oversized Artwork. Catalog thumbnails render imported Artwork without repeating media admission.

User import copies the admitted archive into a unique pending file beside its canonical destination, then publishes it with one same-filesystem rename under the destination's exact file lock. Failed copying or publication leaves an existing archive and filename usable; a failed first import publishes no partial catalog entry. Cleanup removes only the import's staging and pending paths. Native staging creation/copy and the accepted copy/publication sequence settle before interruption can release their cleanup or lock owners; admission and lock waits remain interruptible.

Source filenames are physical locators only. Admission reads `config.meta.id` from the exact file; a source containing multiple admitted files with the same ID fails discovery. Bundled `game.serapack` designates the default slot; additional `*.serapack` files are ordinary bundled catalog entries. Native projections carry transient `isDefault` from the slot’s admitted metadata ID to any user override of that exact identity. A user override of another bundled game never becomes the default. User files override matching bundle metadata IDs regardless of filename. Reads, replacement, removal, retention and incident archives resolve metadata identity and use the admitted filename; user mutation and reads revalidate identity under that exact file lock. Installation and save identities remain package ID/content hash. Maintenance requires a complete successful bounded source scan before treating a current hash as absent; unreadable or truncated discovery conservatively stops reclamation.

Reclamation requires a complete fresh source scan: a truncated or unreadable catalog cannot prove absence. The bounded four-candidate maintenance pass can currently repeat that scan up to eight times, including final deletion checks; ordinary loading retains admitted file records and rechecks only the selected paths.
