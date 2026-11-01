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

Hosted SQL structure has an explicitly requested deployment migration history in
[`database-migration`](../../../src/database-migration/README.md), shared by dev and prod.
Its ordered migration names do not select portable project/save readers or alter
their major-only admission. Runtime requests never perform SQL schema evolution.

## Field ownership

Serakki release version is the only application-format version. Do not add `format`, `formatVersion`, namespaces, duplicated path identities, or fixed-value metadata. `$schema` and schema `$id` are links/identity for JSON Schema, not format versions.

Use the smallest non-derivable payload:

- a path owns filename/directory identity such as item UID/type, note ID, version ID, package/save namespace, and resource ID/kind;
- a payload owns domain data and provenance that cannot be reconstructed safely;
- a manifest stores lengths/hashes only where byte slicing or integrity requires them;
- an external field is valid only when its owner and a reader that cannot derive it are both clear.

## Portable project snapshot

[`CONFIG.md`](../engine/config.md) owns the directory layout. `project.json` is the single strict `ProjectSchema` authoring value: `{ serakki, revision, version, config, resources, notes }`. Config includes the full Item record, optional per-language content translations, and owns package identity through `config.meta.id`. Resource inventory entries contain UID, semantic type and title; typed paths `artwork/<uid>.avif`, `image/<uid>.avif`, `music/<uid>.ogg` and `sfx/<uid>.ogg` own original bodies. Artwork and Image require `<uid>.pack.avif` siblings in the same typed directory; those paths derive from the UID and have no portable inventory fields. Import/replacement starts with identical source and pack bytes; Optimize replaces only the pack. Runtime pack size/version tokens are not persisted in `project.json`. Notes are keyed by Note ID and contain Markdown, links and ordering/freshness timestamps. Runtime URLs, filesystem paths and stat-based version tokens are never persisted. No separate marker, source fragments, sidecars or schema file is read. Pre-stable older project trees are unsupported; current tracked projects were converted directly.

The shared memory repository owns live authoring truth. Filesystem and Bunny are alternative single persistence targets. Autosave confirms one complete text snapshot, coalesces newer changes and retains failures for retry; a pending snapshot is not a durability acknowledgement. There is no recovery copy or cross-document synchronization. Media changes are best effort across body and JSON writes without aggregate rollback. Per-body acknowledgements preserve confirmed originals across pack-write retries. Source export and deletion include both visual files.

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
| Hosted pack | The same compiled `pack.json` bytes at `<project>/pack.json`, with media relocated to `assets/<body-hash>.avif` or `.ogg` within the project. The existing inventory owns UID, type, size and SHA-256; no asset sidecar or URL enters game configuration. Build/upload owns schema, semantic and typed-reference admission. API storage reads through [`readStorageGamePackFx`](../../../src/pack-catalog/fx/readStorageGamePackFx.ts) trust that admission and retain writer-major compatibility, project-directory identity and current manifest SHA-256. Publication copies exact Build bytes without re-encoding media or reserializing configuration. Current manifests replace prior ones; publication removes obsolete project assets. Older clients may need a refresh after deployment. |
| Hosted channel | `catalog.json` stores only `{ serakki, channel }`. Live storage folders and each current full `<project>/pack.json` own game discovery; landing packs live under reserved `site/<project>/` and have no root game manifest. No game list, separate format version or database catalog is written by discovery. |
| Studio build descriptor | `{ projectId, revision, version, contentHash, size, diagnostics }`; disposable result of one directory Build, invalidated by later authored-content changes. Its hash identifies exact pack bytes and their declared media hashes. |
| `.serasave` | UTF-8 JSON `{ version, serakki, state }` below the collision-safe encoded package directory. Path owns package identity; payload owns gameplay compatibility, writer provenance, and complete State. |
| Latest incident environment | Disposable fixed directory `game/incidents/latest/` containing `game.json` with the exact loaded session config/version/writer/hash and `save.serasave` with its latest committed state plus linked `incident.md`, `failure.md`, `history.md`, and `runtime-state.md` text reports. A later fatal failure hard-overwrites these files; modification time identifies freshness. The report is a debugging projection, not a versioned interchange format; captured config/writer and save retain their normal compatibility checks. |
| Diagnostics support ZIP | User-selected disposable archive containing the application version, coarse operating-system/display facts, bounded filtered support logs, the actual last played installed game's metadata and available save slots with their timestamps. Structured support records include installed-game and Studio Board sessions; designated sensitive fields are redacted. Detailed application and MCP logs, complete Studio project files, and all game media bodies are excluded. Authored gameplay names and identifiers can remain in support records, and saves can contain authored game content. The ZIP is a support projection, not a replay or persistence format; [`PRIVACY.md`](../../../PRIVACY.md#5-what-export-diagnostics-contains) describes its content and filtering. |

Shared user preferences are one strictly validated `game/preferences.json` snapshot containing sound, cheat availability, accent, last package identity and the optional Game interface language (`en`, `cs`, `zh-Hans`; absent means English), without a version envelope or legacy scalar readers. Native window mode remains a separate device-local `game/preferences/window.mode.json` file. Application runtime and fatal diagnostics are bounded rotating Markdown for direct human or LLM inspection; every record identifies the application through the root `package.json` version and marks any truncation. The private gameplay session stream remains library-owned JSONL because the session slicer consumes its structure. OAuth records use the protocol's fields; Serakki validates complete identities but adds no format marker. Public MCP and generated JSON schemas use stable explicit IDs so references are never anonymous or `any`.

## Release commits

`main` is Serakki's only long-lived branch and represents the current development snapshot. A release version tag identifies one concrete `main` commit. A bad release is fixed on `main` and followed by a new release; existing tags are not moved and user data is not downgraded.

## Game admission and delivery

Game opens only a compiled build directory. Admission reads `pack.json` directly and reuses completed-config semantic invariants and typed Resource-reference validation without discovering or compiling Studio files. Media bodies remain opaque and lazy. Exact pack bytes own content identity; explicit artifact verification checks declared media sizes and hashes. Studio projects are private authoring inputs and are never playable without Build.

Projects, compiled packs and catalog descriptors carry no application target. The application mode belongs to the build; pack admission validates identity, writer compatibility, config semantics and typed resource references independently of that mode. Mini distributions contain only their default bundled game. The immutable Mini application mode admits only that bundled slot; registered overrides and additional games cannot replace or supplement it. Tracked projects use the current strict schema directly, without a legacy target reader or migration.

The backend serves admitted resource files through lazy `/api/media/game` URLs with HEAD, byte ranges and streaming. Desktop and browser use the same API and opaque save-byte contracts. Catalog registration stores external directory roots without copying them. Bundled games live under `game/default/` and `game/additional/<encoded packageId>/` in the application resources. The default slot determines launcher identity, inherited in full Serakki by a registered user override of that exact package ID. Mini ignores external registrations and admits its default slot directly. A session captures config at startup and retains a client-owned URL session; there is no hot reload, extraction, installation cache, filesystem lease, PID marker or background retention sweep. Directory files must remain available while used.

Build compiles private Studio sources into the single native/hosted pack schema and flat media layout. Game reads that compiled artifact; Studio source import/export remains a separate authoring concern. The source project remains the authoring master; original media is unchanged. Standard archive transport can move release handoffs between build jobs, but no product archive import/export or custom Serapack binary format is part of this flow.

Authored-game validation compiles projects and validates typed resource references without output preparation. The complete source/build and test gate runs locally as an explicit workflow step before release or deployment: `argc check --project game/serakki --project game/serakki-mini`. Neither `release` nor `deploy` invokes this gate automatically. Native-boundary regressions establish behavior only on the executing operating system; record other platforms separately.

Local release prepares native website inputs and each game Build once, then compiles each application mode once and packages its prepared bytes concurrently for all primary platforms. Every accepted platform job settles before the next mode can replace shared inputs. Full Serakki and standalone Mini stage the same current Mini Build; there is no persistent cache or implicit reuse of old output. Native packaging compares every bundled file with its canonical staged tree.

The operator invokes `argc release <version>` from clean, committed `main` on an Apple Silicon Mac. The version has no `v`; release derives `v<version>` and `changelog/v<version>.md`. An existing changelog is committed; a missing one opens the template in `$EDITOR` and asks `Y/n`. Cancelling retains the draft without version/tag changes. Release writes package/lock versions and every tracked `game/*/project.json` Serakki writer stamp, preserving gameplay versions, revisions, schemas and media. Missing manifests fail before mutation; failed version preparation restores the original tracked checkout. Release commits the version files, manifests and changelog using its unchanged text, then creates or verifies the local immutable tag. Unchanged retries add no commit. Existing tags never move. Release loads or requests the account name in Git-ignored `.steam/user.local`, admits SteamCMD-managed authentication and rechecks the source checkout before version/tag writes; our local file stores no password or token. It performs no Git fetch/push or Actions dispatch; it delivers Mini to Steam `test` after packaging, or explicitly to `default` with `--live`, while full Serakki Steam delivery remains separate. Live mode alone requires local ignored publisher credentials and admits API branch access before version writes; it leaves `test` unchanged.

Release replaces the disposable `.out/release/` contents and produces both full Serakki and standalone Mini for macOS arm64 and Windows x64. Each edition has DMG and EXE respectively; desktop ZIP distributions are not built or offered. Final filenames are `serakki[-mini]-<arch>.<ext>`, without the version; embedded metadata owns it. Full Serakki embeds the same canonical Mini file bytes as standalone Mini. Canonical games and diagnostics remain internal, and only the four final installers enter `.out/release/`. The same release exports complete verified application trees separately under `.out/steam/<mode>/<platform>/`: Windows unpacked roots and signed, notarized, stapled macOS app bundles. These are SteamPipe payloads, not additional installers or a new game-data format. The command reports readiness only after all packages succeed, Mini SteamPipe Preview/upload succeeds with fresh receipts, the selected branch is admitted, and source still matches its release commit. Normal release activates `test` via SteamPipe. `--live` uploads with no SetLive and activates exactly the fresh BuildID on Publisher API `public` (Steam `default`) after the source check; success requires observing that BuildID on the branch. HTTP 201 mobile authorization remains pending, with bounded readback and failure on timeout. The Steam input fixes the Mini App ID and platform depots, and uses the exact already packaged trees with the release version/SHA in its description. Failed runs may leave partial files and retain the local commit/tag for retry. macOS release artifact production requires signing and notarization; ordinary `build-desktop` installers remain unsigned and do not contact Apple. Actual installation/runtime proof, later promotion of an already uploaded test BuildID, Store publication, Coming Soon, Valve review, the initial game release and web installer publication remain separate. See [`DEVELOPMENT.md`](development.md) for commands.
