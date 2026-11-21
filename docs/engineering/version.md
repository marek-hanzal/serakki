# Serakki version and external data contract

This document owns release compatibility, persisted identity, save slots and playable directory admission. Exact structures live in the linked schemas; data roots in [architecture.md](architecture.md#persistence-and-data).

## Compatibility promise

A Serakki release is `<major>.<minor>.<patch>[-prerelease]`. The table is the durable promise from the declared stable baseline on.

| Change | Contract |
| --- | --- |
| Major | May break any earlier Serakki-owned data. Migration is an explicit product decision, never implied. |
| Minor | Preserves every supported game directory, save, Studio project and other external contract of the previous release. A migration is optional and must be proven safe. |
| Patch | Fixes without material gameplay, architecture or data-contract impact; inherits the minor guarantee. |

Every persisted writer stamp records the complete release version, including prerelease. Reader admission uses only the major:

- A matching major is admitted regardless of minor, patch or prerelease; a mismatching major is rejected as incompatible.
- No version component ever selects a parser, migration, fallback or conditional path, and version admission never bypasses strict validation, semantic invariants or integrity checks.

Owners: [`SerakkiAppVersion`](../../@game/src/application-version/constant/SerakkiAppVersion.ts), [`readSerakkiVersionIncompatibilityFn`](../../@game/src/application-version/fn/readSerakkiVersionIncompatibilityFn.ts).

### Gameplay version

- A project's gameplay version is `<major>.<minor>[-suffix]`, chosen by the author at Build ([`VersionSchema`](../../@game/src/game-version/schema/VersionSchema.ts)).
- A save and its game are compatible when gameplay majors match, by the same major-only rule; writers stamp the complete string.
- Studio stores it as output settings with no effect on the live Board or authoring revision.

## Pre-stable policy

- The compatibility guarantee begins with **1.0.0**; **0.6.0** is the development, playtest and Early Access stabilization release, not the baseline.
- Until Marek declares the stable baseline, every format moves forward without compatibility ([AGENTS.md](../../AGENTS.md#product-constraints)). A `0.5.0` file may therefore pass the `0.x` gate yet fail the current strict shape; the minor guarantee is not retroactive.
- Communicating discarded pre-stable data is a product decision, not a reason to keep dead readers.

## Field ownership

- The Serakki release version is the only application-format version; never add `format`, `formatVersion`, namespaces, duplicated path identities or fixed-value metadata.
- `$schema` and schema `$id` are JSON Schema identity, not format versions; public schemas use stable explicit IDs.
- A path owns filename/directory identity: item UID/type, version ID, package/save namespace, resource ID/kind.
- A payload owns domain data and provenance that cannot be safely reconstructed.
- A manifest stores lengths and hashes only where byte slicing or integrity requires them.
- An external field is valid only when its owner and a reader that cannot derive it are both clear.
- Runtime URLs, filesystem paths and stat-based version tokens are never persisted.
- Preferences snapshots are strictly validated without a version envelope.

## Persisted artifacts

| Artifact | Schema | Notes |
| --- | --- | --- |
| Studio project `project.json` | [`ProjectSchema`](../../@studio/src/game-config-source/schema/ProjectSchema.ts) | Layout and media siblings: [studio-project](../domains/studio-project.md#portable-project). Package identity is `config.meta.id`. |
| Playable directory `pack.json` | [`GamePackSchema`](../../@game/src/game-pack/schema/GamePackSchema.ts) | [Playable directory](#playable-directory). |
| `.serasave` | [`SerakkiSaveSchema`](../../@game/src/game-persistence/schema/SerakkiSaveSchema.ts) | Path owns package identity; payload owns gameplay compatibility, writer and complete State. |
| Save slots | [`GameSaveSlotSchema`](../../@game/src/game-persistence/schema/GameSaveSlotSchema.ts) | [Save slots](#save-slots). |
| Studio build descriptor | [`StudioProjectBuildSchema`](../../@studio/src/studio-build/schema/StudioProjectBuildSchema.ts) | Disposable; invalidated by later authored changes. |
| Translation exchange | [`PackTranslationExchangeSchema`](../../@studio/src/pack-translation/schema/PackTranslationExchangeSchema.ts) | Authoring interchange, not a project sidecar or runtime format. |
| Studio catalog | [`ProjectCatalogSchema`](../../@studio/src/project-authoring/schema/ProjectCatalogSchema.ts) | Discovery roots, ownership and timestamps only; never project identity or mutable fields. |
| Latest incident | [`GameIncidentSnapshotSchema`](../../@game/src/game-incident/schema/GameIncidentSnapshotSchema.ts) | Debugging projection, not an interchange format ([`GameIncidentFiles`](../../@game/src/game-incident/constant/GameIncidentFiles.ts)). |
| Diagnostics support ZIP | — | Support projection, not a persistence format ([PRIVACY.md](../../PRIVACY.md#5-what-export-diagnostics-contains)). |

- Selecting a translation language changes no config or save bytes; authoring a translation changes the project revision and pack hash.

## Save slots

- Installed games keep Current, a separate Manual save and independent 5-minute, 30-minute and 4-hour checkpoints ([`createFilesystemGameSaveFilesFx`](../../@game/src/game-persistence/fx/createFilesystemGameSaveFilesFx.ts)).
- Current autosaves a complete checkpoint once per [interval](../../@game/src/installed-game/fx/createGameFx.ts) of changed gameplay, through the serialized save owner in [`createEngineWorkerExecutionFx`](../../@game/src/engine-worker/fx/createEngineWorkerExecutionFx.ts); manual saves and ordinary finalization write immediately through the same owner.
- Checkpoints use real elapsed time and persisted timestamps, unaffected by Speed up. Each missing checkpoint initializes on the first successful Current save; later saves replace only due checkpoints, including after restart or a long gap. They are refresh intervals, not exact ages.
- Studio Board sessions are ephemeral and never save.
- Slots live under `<data-root>/game/saves/<encoded-package-id>/`.
- The [filename encoder](../../@game/src/game-directory/fn/encodeGameProjectFileStemFn.ts) preserves exact UTF-16 identity on case-insensitive filesystems; package identities are never case-normalized.
- Every slot uses the same codec and compatibility checks.
- File modification time is the snapshot timestamp, set before the atomic rename; no sidecar exists.
- Each replacement is individually atomic; a later failure does not roll back earlier slots.
- One package lock serializes reads, writes, restore and deletion.
- Restoring validated bytes replaces Current without rotating checkpoints.
- Player Save/Load controls: [presentation.md](../game/presentation.md#save-and-load-controls).

## Playable directory

- Game opens only a compiled directory: flat `pack.json` plus `<encoded resource UID>.avif`/`.ogg` bodies.
- Exact `pack.json` bytes own content identity.
- No Studio source, source-schema reference, filesystem path or CDN URL is present; there is no source fallback.
- Admission reads `pack.json`, reuses completed-config invariants and typed resource validation, and never opens media.
- Explicit export, install or staging verifies declared media sizes and hashes.
- Projects, packs and catalog descriptors carry no application target; Mini admits only its bundled default slot ([game-catalog](../domains/game-catalog.md)).
- Studio projects are private authoring inputs and never playable without Build.
- The public example pack is served unchanged at `/__packs/site/<pack SHA-256>/` ([Web](../domains/web.md)).
- There is no product archive or custom Serapack binary format.

## Release commits

- `main` is the only long-lived branch.
- A release tag identifies one `main` commit; tags never move.
- A bad release is fixed on `main` by a new release; user data is never downgraded.
- Writer provenance is updated explicitly with [`project stamp`](../domains/cli.md); build never stamps.
