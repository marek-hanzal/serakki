# Serakki version and external data contract

This document owns release compatibility, persisted identity, and playable directory admission. Exact structural schemas remain in source; filesystem publication mechanics live in [`ARCHITECTURE.md`](architecture.md).

## Compatibility promise

A Serakki release is `<major>.<minor>.<patch>[-prerelease]`. The table is the durable promise for data at and after the product owner's explicitly declared stable baseline; the temporary pre-stable override below governs older development shapes.

| Change | Contract |
| --- | --- |
| Major | May break any earlier Serakki-owned data. Migration is an explicit product decision, never an implied promise. |
| Minor | Must preserve every supported game directory, save, Studio project and other external contract from the previous release. A migration may implement compatibility, but is optional and must be proven safe. |
| Patch | Contains fixes without material gameplay, architecture, or data-contract impact and inherits the minor guarantee. |

Every persisted Serakki writer stamp records the complete release version, including prerelease provenance. Reader admission uses only its major:

- matching major is admitted regardless of minor/patch/prerelease ordering;
- mismatching major is rejected as incompatible;
- minor/patch must never select a parser, migration, fallback, or conditional data path;
- version admission never bypasses strict validation, semantic invariants, or integrity checks.

Project-owned gameplay version uses `<major>.<minor>[-suffix]` and is a separate authority chosen by the author at Build. A save and its game are compatible when their gameplay majors match; minor and suffix cannot reject data or choose another reader. Writers stamp the complete string. The Studio stores the major, minor and optional suffix as output settings, with no effect on its live Board or authoring revision.

## Pre-stable policy

The product owner designated **0.6.0** as the stabilization release for development,
playtest and Early Access on 2026-10-24. It does not establish the stable data
baseline: the compatibility guarantee begins with **1.0.0**. The pre-stable
policy below continues to apply throughout the 0.x series.

Until the product owner explicitly declares the stable shape baseline, Serakki may move persisted structures forward without migrations, legacy readers, obsolete-shape fixtures, or compatibility abstractions unless requested. This pre-stable exception overrides minor shape preservation: for example, a structurally obsolete file written by `0.5.0` may pass the `0.x` version gate but fail the current strict shape in `0.6.0`. Its version number still must not trigger a separate reader.

The first declared stable release establishes the durable baseline for data it supports. From that point, the minor guarantee applies to that baseline and later supported data; it is not retroactive to obsolete development shapes. Major-only version admission applies now. Public communication about discarded pre-stable data is a product decision, not a reason to preserve dead readers.

## Field ownership

Serakki release version is the only application-format version. Do not add `format`, `formatVersion`, namespaces, duplicated path identities, or fixed-value metadata. `$schema` and schema `$id` are links/identity for JSON Schema, not format versions.

Use the smallest non-derivable payload:

- a path owns filename/directory identity such as item UID/type, note ID, version ID, package/save namespace, and resource ID/kind;
- a payload owns domain data and provenance that cannot be reconstructed safely;
- a manifest stores lengths/hashes only where byte slicing or integrity requires them;
- an external field is valid only when its owner and a reader that cannot derive it are both clear.

## Portable project snapshot

[`CONFIG.md`](../engine/config.md) owns the directory layout. `project.json` is the single strict `ProjectSchema` authoring value: `{ serakki, revision, version, config, resources, notes }`. Config includes the full Item record, optional per-language content translations, and owns package identity through `config.meta.id`. Resource inventory entries contain UID, semantic type and title; typed paths `artwork/<uid>.avif`, `image/<uid>.avif`, `music/<uid>.ogg` and `sfx/<uid>.ogg` own original bodies. Artwork and Image require `<uid>.pack.avif` siblings in the same typed directory; those paths derive from the UID and have no portable inventory fields. Import/replacement starts with identical source and pack bytes; Optimize replaces only the pack. Runtime pack size/version tokens are not persisted in `project.json`. Notes are keyed by Note ID and contain Markdown, links and ordering/freshness timestamps. Runtime URLs, filesystem paths and stat-based version tokens are never persisted. No separate marker, source fragments, sidecars or schema file is read. Pre-stable older project trees are unsupported; current tracked projects were converted directly.

The shared memory repository owns live authoring truth. Desktop persists to the project filesystem. The website demo uses a temporary memory repository. Autosave confirms one complete text snapshot, coalesces newer changes and retains failures for retry; a pending snapshot is not a durability acknowledgement. There is no recovery copy or cross-document synchronization. Media changes are best effort across body and JSON writes without aggregate rollback. Per-body acknowledgements preserve confirmed originals across pack-write retries. Source export and deletion include both visual files.

The Studio installation catalog stores discovery roots, managed/external ownership, and timestamps only. It never copies canonical project identity or mutable project fields.

Translation exchange JSON contains project identity, one target language and current source-field entries; it is an authoring interchange document, not an additional project sidecar or runtime format. Imports validate targets and full English sources and replace that language through the existing project revision boundary. Compiled `pack.json.config` retains those translations. Selecting a language changes no config or save bytes, gameplay version, Item/Line identity or resource reference; authoring a translation naturally changes the normal project revision and exact pack hash. No compatibility readers or migrations accompany this optional feature.

## Installed save slots

Each game stores `current.serasave`, `manual.serasave`, `5-min.serasave`, `30-min.serasave`, and `4-hour.serasave` beneath `<selected-user-data-root>/game/saves/<encoded-package-id>/`. Ordinary desktop launches retain `~/.serakki`; Steam and explicit `--data` root selection belong to [`ARCHITECTURE.md`](architecture.md#process-and-runtime-roots). Each file uses the same save codec and compatibility checks. Filesystem modification time is the snapshot timestamp; it is set on the temporary file before atomic rename publishes bytes and timestamp together. No timestamp sidecar or save-format change is required.

The shared filename encoder preserves exact UTF-16 identity even on case-insensitive filesystems: literal uppercase ASCII, dots and `*` are percent-escaped, and bare Windows device names escape their first character. Percent triplets produced by URI/WTF-8 encoding remain intact; safe lowercase stems stay unchanged. Package identities are never case-normalized.

Current follows autosave and final save. Each checkpoint initializes on the first current save and refreshes independently when its own real-time interval elapses, including after restart or a long gap. The interval is not a promise of exact snapshot age. Manual save only replaces its own slot. Restoring validated bytes replaces Current without rotating checkpoints. One package lock serializes reads, writes, restore, and deletion. Each replacement is atomic individually; a later checkpoint failure does not roll back earlier successful slots, and failed slots remain due for retry. Reset deletes the complete game save directory. Studio Board sessions remain ephemeral.

## Built and runtime artifacts

| Artifact | Contract |
| --- | --- |
| Playable directory | Flat `pack.json` plus `<encoded resource UID>.avif`/`.ogg` bodies. `GamePackSchema` owns compiled config, project identity, gameplay version, Serakki writer, source revision and typed resource metadata/body hashes. Exact pack bytes own content identity. No Studio source files, source-schema references, filesystem paths or CDN URLs are present. Game accepts only this format with no source fallback. Build copies each required visual `.pack.avif` to its flat `.avif` name and preserves audio bytes; originals stay in the source project. No image conversion, derivative cache or source fallback runs during Build. Ordinary admission does not open media; explicit export/install/staging verifies all declared bytes. |
| Public example pack | Website preparation copies the same compiled `pack.json` bytes to `/__packs/site/<project>/pack.json`. The pack inventory supplies exact UID, type, byte size and SHA-256. Media is published beside the manifest at `assets/<body-hash>.<extension>` on the same public origin. |

| Studio build descriptor | `{ projectId, revision, version, contentHash, size, diagnostics }`; disposable result of one directory Build, invalidated by later authored-content changes. Its hash identifies exact pack bytes and their declared media hashes. |
| `.serasave` | UTF-8 JSON `{ version, serakki, state }` below the collision-safe encoded package directory. Path owns package identity; payload owns gameplay compatibility, writer provenance, and complete State. |
| Latest incident environment | Disposable fixed directory `game/incidents/latest/` containing `game.json` with the exact loaded session config/version/writer/hash and `save.serasave` with its latest committed state plus linked `incident.md`, `failure.md`, `history.md`, and `runtime-state.md` text reports. A later fatal failure hard-overwrites these files; modification time identifies freshness. The report is a debugging projection, not a versioned interchange format; captured config/writer and save retain their normal compatibility checks. |
| Diagnostics support ZIP | User-selected disposable archive containing the application version, coarse operating-system/display facts, bounded filtered support logs, the actual last played installed game's metadata and available save slots with their timestamps. Structured support records include installed-game and Studio Board sessions; designated sensitive fields are redacted. Detailed application and MCP logs, complete Studio project files, and all game media bodies are excluded. Authored gameplay names and identifiers can remain in support records, and saves can contain authored game content. The ZIP is a support projection, not a replay or persistence format; [`PRIVACY.md`](../../../PRIVACY.md#5-what-export-diagnostics-contains) describes its content and filtering. |

Each app owns a strictly validated preferences snapshot without a version envelope or legacy scalar readers. Game stores sound, graphics, cursor size, cheat availability, tutorial completion, Simple mode, last package identity and optional interface language (`en`, `cs`, `zh-Hans`; absent means English) in `game/preferences.json`. Studio stores only sound, graphics and cursor size in `preferences.json` below its own data root. The brand palette is fixed in CSS. Native window mode stays device-local: `game/preferences/window.mode.json` in Game, `preferences/window.mode.json` in Studio. Application runtime and fatal diagnostics are bounded rotating Markdown for direct human or LLM inspection; every record identifies the application through the `@game/package.json` version and marks any truncation. The private gameplay session stream remains library-owned JSONL because the session slicer consumes its structure. OAuth records use the protocol's fields; Serakki validates complete identities but adds no format marker. Public MCP and generated JSON schemas use stable explicit IDs so references are never anonymous or `any`.

## Release commits

`main` is Serakki's only long-lived branch and represents the current development snapshot. A release version tag identifies one concrete `main` commit. A bad release is fixed on `main` and followed by a new release; existing tags are not moved and user data is not downgraded. Annotated `ancient/<name>` tags record historical source checkpoints outside the release namespace.

## Game admission and delivery

Game opens only a compiled build directory. Admission reads `pack.json` directly and reuses completed-config semantic invariants and typed Resource-reference validation without discovering or compiling Studio files. Media bodies remain opaque and lazy. Exact pack bytes own content identity; explicit artifact verification checks declared media sizes and hashes. Studio projects are private authoring inputs and are never playable without Build.

Projects, compiled packs and catalog descriptors carry no application target. The application mode belongs to the build; pack admission validates identity, writer compatibility, config semantics and typed resource references independently of that mode. Mini distributions contain only their default bundled game. The immutable Mini application mode admits only that bundled slot; registered overrides and additional games cannot replace or supplement it. Tracked projects use the current strict schema directly, without a legacy target reader or migration.

The desktop backend serves admitted resource files through lazy `/api/media/game` URLs with HEAD, byte ranges and streaming. Website demos fetch static example packs and media and keep game state in memory. Catalog registration stores external directory roots without copying them. Bundled games live under `game/default/` and `game/pack/<encoded packageId>/` in the application resources. The default slot determines launcher identity, inherited in full Serakki by a registered user override of that exact package ID. Mini ignores external registrations and admits its default slot directly. A session captures config at startup and retains a client-owned URL session; there is no hot reload, extraction, installation cache, filesystem lease, PID marker or background retention sweep. Directory files must remain available while used.

Build compiles Studio sources into the single pack schema and flat media layout. Game reads that compiled artifact; Studio source import/export remains a separate authoring concern. The source project remains the authoring master; original media is unchanged. Standard archive transport can move release handoffs between build jobs, but no product archive import/export or custom Serapack binary format is part of this flow.

Authored-game validation compiles projects and validates typed resource references without output preparation. Module-owned mise checks and the existing complete test suites own local validation; build/package and authored-project checks remain explicit additional steps where relevant. No repository-wide check or release command is restored. Native-boundary regressions establish behavior only on the executing operating system; record other platforms separately.

Desktop `build-macos` and `build-win` prepare the renderer, selected Game packs where applicable, matching Electron/native outputs and package in order. Aggregate `build` completes macOS before Windows. Complete flows and individual desktop-output writers share a native mise lock, preventing another task from replacing their prepared inputs during packaging. Renderer, main/preload and Game pack staging remain shared working slots; native binaries have distinct platform paths. Low-level `package-*` tasks consume the latest prepared files without source/edition verification. Keep source unchanged throughout a complete build; when using separate phases, finish matching preparation and packaging before switching the selection.

Version preparation, release commit/tag creation, signing/notarization and Steam delivery automation remain pending. The current build tasks do not mutate package/project versions, create tags or publish artifacts. Any restored release flow must preserve writer stamps, project revisions and media according to this document and bind delivery to a clean committed source revision and immutable release tag.

The explicit CLI `project stamp --root <directory> --serakki <release>` updates
writer provenance for snapshots admitted by the current Studio `ProjectSchema`.
It considers the directory itself and its direct children, skips invalid projects,
and keeps their bytes unchanged. Valid projects retain their gameplay version,
revision, authored data and media; only the `serakki` field is replaced. Validation
and atomic publication share the existing per-project Studio lock. Stamping
ignores writer-major compatibility and can set any structurally valid release
version; it neither compiles gameplay nor opens media. It accepts only the current
schema, without migrations. Ordinary readers/builds retain major admission, and
build never invokes stamping implicitly. Earlier writes remain if a later write fails.

Current unsigned outputs live under each app's `.out/desktop/release/`: a macOS arm64 `.app`, or a Windows x64 NSIS installer plus unpacked app. Installer filenames identify edition and architecture without embedding the version; package metadata owns it. Signed macOS distribution requires signing and notarization before release readiness. Steam export/upload, branch activation and readback, installation/runtime proof, Store publication, Coming Soon, Valve review and web publication remain separate from packaging. See [Development](development.md) for current commands.
