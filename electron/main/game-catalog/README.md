# Native game directory catalog

The Game reads the same portable tree as the Editor. [`CONFIG.md`](../../../CONFIG.md) owns that layout; this map owns native discovery, external registrations and resource URL lifetime.

| Owner | Responsibility |
| --- | --- |
| [`createFilesystemGameDirectoryCatalogFx`](createFilesystemGameDirectoryCatalogFx.ts) | Admits bundled/external roots, serializes registration/removal and retains process-owned resource URL sessions. |
| [`readGameDirectoryFx`](../../../src/game-directory/fx/readGameDirectoryFx.ts) | Executes the canonical compiler/validation, inventories media and derives exact config/resource content identity. |
| [`loadGameDirectoryFx`](../../../src/game-catalog/fx/loadGameDirectoryFx.ts) | Retains a native URL session in the consumer Scope. |
| [`createGameFx`](../../../src/installed-game/fx/createGameFx.ts) | Creates the installed session with the admitted configuration and lazy resource URLs. |

These are behavior/lifecycle edges. Renderer catalog descriptors are projections, not another source of filesystem identity.

## Admission and registrations

Bundled `default/` designates the default slot. Additional games live under `additional/<encoded packageId>/`. Identity comes only from compiled `config.meta.id`. Duplicate identities within one source reject admission; a registered external directory overrides the matching bundled identity and inherits its default designation. A different game cannot become default merely by registration.

External registration records only root paths in `game/games/directories.json`; it copies no game files. Removing a registration preserves the selected source directory. Runtime admission rejects Game content in Mini before load. Strict source/config/sidecar and reference admission reuse the existing compiler; media bodies remain opaque until a consumer uses them.

## Resource lifetime

Electron main captures resource paths for each admitted load and returns lazy `serakki://app/game/resource` URLs. The protocol serves registered contained paths and preserves media byte ranges. Each resource URL session belongs to the exact renderer generation and consumer Scope; normal release, renderer destruction and process failure retire its path map. Bootstrap cancellation cannot leak an admitted session.

This lifetime owns URL grants only. It does not pin, copy, update or delete directory files. Game captures config on load; external edits do not hot-reload it. Keep the directory available and unchanged while a session uses its media. There is no extraction cache, installation manifest, filesystem lease, PID ownership, retired marker or retention sweep.

## Impact

Catalog, protocol, desktop staging and installed-session bootstrap are affected by path/admission changes. Save storage and gameplay compatibility retain their independent contracts. Editor project ownership, revision-guarded writes and Board lifecycle do not change merely because Game opens the same directory format.
