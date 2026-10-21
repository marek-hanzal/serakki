# Serakki version and external data contract

This document owns release compatibility, persisted identity, and playable directory admission. Exact structural schemas remain in source; filesystem publication mechanics live in [`ARCHITECTURE.md`](ARCHITECTURE.md).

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

Until the product owner explicitly declares the stable shape baseline, Serakki may move persisted structures forward without migrations, legacy readers, obsolete-shape fixtures, or compatibility abstractions unless requested. This pre-stable exception overrides minor shape preservation: for example, a structurally obsolete file written by `0.5.0` may pass the `0.x` version gate but fail the current strict shape in `0.6.0`. Its version number still must not trigger a separate reader.

The first declared stable release establishes the durable baseline for data it supports. From that point, the minor guarantee applies to that baseline and later supported data; it is not retroactive to obsolete development shapes. Major-only version admission applies now. Public communication about discarded pre-stable data is a product decision, not a reason to preserve dead readers.

Hosted SQL structure has an explicitly requested deployment migration history in
[`database-migration`](src/database-migration/README.md), shared by dev and prod.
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

[`CONFIG.md`](CONFIG.md) owns the directory layout. `project.json` is the single strict `ProjectSchema` authoring value: `{ serakki, revision, version, config, resources, notes }`. Config includes the full Item record and owns package identity through `config.meta.id`. Resource inventory entries contain UID, semantic type and title; typed paths `artwork/<uid>.avif`, `image/<uid>.avif`, `music/<uid>.ogg` and `sfx/<uid>.ogg` own original bodies. Artwork and Image require `<uid>.pack.avif` siblings in the same typed directory; those paths derive from the UID and have no portable inventory fields. Import/replacement starts with identical source and pack bytes; Optimize replaces only the pack. Runtime pack size/version tokens are not persisted in `project.json`. Notes are keyed by Note ID and contain Markdown, links and ordering/freshness timestamps. Runtime URLs, filesystem paths and stat-based version tokens are never persisted. No separate marker, source fragments, sidecars or schema file is read. Pre-stable older project trees are unsupported; current tracked projects were converted directly.

The shared memory repository owns live authoring truth. Filesystem and Bunny are alternative single persistence targets. Autosave confirms one complete text snapshot, coalesces newer changes and retains failures for retry; a pending snapshot is not a durability acknowledgement. There is no recovery copy or cross-document synchronization. Media changes are best effort across body and JSON writes without aggregate rollback. Per-body acknowledgements preserve confirmed originals across pack-write retries. Source export and deletion include both visual files.

The Studio installation catalog stores discovery roots, managed/external ownership, and timestamps only. It never copies canonical project identity or mutable project fields.

## Installed save slots

Each game stores `current.serasave`, `manual.serasave`, `5-min.serasave`, `30-min.serasave`, and `4-hour.serasave` beneath `~/.serakki/game/saves/<encoded-package-id>/`. Each file uses the same save codec and compatibility checks. Filesystem modification time is the snapshot timestamp; it is set on the temporary file before atomic rename publishes bytes and timestamp together. No timestamp sidecar or save-format change is required.

The shared filename encoder preserves exact UTF-16 identity even on case-insensitive filesystems: literal uppercase ASCII, dots and `*` are percent-escaped, and bare Windows device names escape their first character. Percent triplets produced by URI/WTF-8 encoding remain intact; safe lowercase stems stay unchanged. Package identities are never case-normalized.

Current follows autosave and final save. Each checkpoint initializes on the first current save and refreshes independently when its own real-time interval elapses, including after restart or a long gap. The interval is not a promise of exact snapshot age. Manual save only replaces its own slot. Restoring validated bytes replaces Current without rotating checkpoints. One package lock serializes reads, writes, restore, and deletion. Each replacement is atomic individually; a later checkpoint failure does not roll back earlier successful slots, and failed slots remain due for retry. Reset deletes the complete game save directory. Studio Board sessions remain ephemeral.

## Built and runtime artifacts

| Artifact | Contract |
| --- | --- |
| Playable directory | Flat `pack.json` plus `<encoded resource UID>.avif`/`.ogg` bodies. `GamePackSchema` owns compiled config, project identity, gameplay version, Serakki writer, source revision and typed resource metadata/body hashes. Exact pack bytes own content identity. No Studio source files, source-schema references, filesystem paths or CDN URLs are present. Game accepts only this format with no source fallback. Build copies each required visual `.pack.avif` to its flat `.avif` name and preserves audio bytes; originals stay in the source project. No image conversion, derivative cache or source fallback runs during Build. Ordinary admission does not open media; explicit export/install/staging verifies all declared bytes. |
| Hosted pack | The same compiled `pack.json` bytes at `<project>/pack.json`, with media relocated to `assets/<body-hash>.avif` or `.ogg` within the project. The existing inventory owns UID, type, size and SHA-256; no asset sidecar or URL enters game configuration. Build/upload owns schema, semantic and typed-reference admission. API storage reads through [`readStorageGamePackFx`](src/pack-catalog/fx/readStorageGamePackFx.ts) trust that admission and retain writer-major compatibility, project-directory identity and current manifest SHA-256. Publication copies exact Build bytes without re-encoding media or reserializing configuration. Current manifests replace prior ones; publication removes obsolete project assets. Older clients may need a refresh after deployment. |
| Hosted channel | `catalog.json` stores only `{ serakki, channel }`. Live storage folders and each current full `<project>/pack.json` own game discovery; landing packs live under reserved `site/<project>/` and have no root game manifest. No game list, separate format version or database catalog is written by discovery. |
| Studio build descriptor | `{ projectId, revision, version, contentHash, size, diagnostics }`; disposable result of one directory Build, invalidated by later authored-content changes. Its hash identifies exact pack bytes and their declared media hashes. |
| `.serasave` | UTF-8 JSON `{ version, serakki, state }` below the collision-safe encoded package directory. Path owns package identity; payload owns gameplay compatibility, writer provenance, and complete State. |
| Latest incident environment | Disposable fixed directory `game/incidents/latest/` containing `game.json` with the exact loaded session config/version/writer/hash and `save.serasave` with its latest committed state plus linked `incident.md`, `failure.md`, `history.md`, and `runtime-state.md` text reports. A later fatal failure hard-overwrites these files; modification time identifies freshness. The report is a debugging projection, not a versioned interchange format; captured config/writer and save retain their normal compatibility checks. |
| Diagnostics support ZIP | User-selected disposable archive containing the application version, coarse operating-system/display facts, bounded filtered support logs, the actual last played installed game's metadata and available save slots with their timestamps. Structured support records include installed-game and Studio Board sessions; designated sensitive fields are redacted. Detailed application and MCP logs, complete Studio project files, and all game media bodies are excluded. Authored gameplay names and identifiers can remain in support records, and saves can contain authored game content. The ZIP is a support projection, not a replay or persistence format; [`PRIVACY.md`](PRIVACY.md#5-what-export-diagnostics-contains) describes its content and filtering. |

Shared user preferences are one strictly validated `game/preferences.json` snapshot containing sound, cheat availability, accent and last package identity, without a version envelope or legacy scalar readers. Native window mode remains a separate device-local `game/preferences/window.mode.json` file. Application runtime and fatal diagnostics are bounded rotating Markdown for direct human or LLM inspection; every record identifies the application through the root `package.json` version and marks any truncation. The private gameplay session stream remains library-owned JSONL because the session slicer consumes its structure. OAuth records use the protocol's fields; Serakki validates complete identities but adds no format marker. Public MCP and generated JSON schemas use stable explicit IDs so references are never anonymous or `any`.

## Release commits

`main` is Serakki's only long-lived branch and represents the current development snapshot. A release version tag identifies one concrete `main` commit. A bad release is fixed on `main` and followed by a new release; existing tags are not moved and user data is not downgraded.

## Game admission and delivery

Game opens only a compiled build directory. Admission reads `pack.json` directly and reuses completed-config semantic invariants and typed Resource-reference validation without discovering or compiling Studio files. Media bodies remain opaque and lazy. Exact pack bytes own content identity; explicit artifact verification checks declared media sizes and hashes. Studio projects are private authoring inputs and are never playable without Build.

Projects, compiled packs and catalog descriptors carry no application target. The application mode belongs to the build; pack admission validates identity, writer compatibility, config semantics and typed resource references independently of that mode. Mini distributions contain only their default bundled game. The immutable Mini application mode admits only that bundled slot; registered overrides and additional games cannot replace or supplement it. Tracked projects use the current strict schema directly, without a legacy target reader or migration.

The backend serves admitted resource files through lazy `/api/media/game` URLs with HEAD, byte ranges and streaming. Desktop and browser use the same API and opaque save-byte contracts. Catalog registration stores external directory roots without copying them. Bundled games live under `game/default/` and `game/additional/<encoded packageId>/` in the application resources. The default slot determines launcher identity, inherited in full Serakki by a registered user override of that exact package ID. Mini ignores external registrations and admits its default slot directly. A session captures config at startup and retains a client-owned URL session; there is no hot reload, extraction, installation cache, filesystem lease, PID marker or background retention sweep. Directory files must remain available while used.

Build compiles private Studio sources into the single native/hosted pack schema and flat media layout. Game reads that compiled artifact; Studio source import/export remains a separate authoring concern. The source project remains the authoring master; original media is unchanged. Standard archive transport can move release handoffs between build jobs, but no product archive import/export or custom Serapack binary format is part of this flow.

Development-branch game validation compiles authored projects and validates typed references without output preparation. Linux owns the production source/build gate and complete test suite; macOS and Windows repeat explicit native-boundary regressions. Release freshly prepares each configured game's directory on one Linux runner, compiles its application mode, and transfers those exact application and directory handoffs to native packaging. Native packaging compares every bundled file with the canonical staged tree. See [`DEVELOPMENT.md`](DEVELOPMENT.md) for operation commands and hosted delivery mechanics.

The release operator invokes `argc release <version>` from clean, committed `main`, using a version without `v`, such as `0.5.3` or `0.5.3-dev.1`. Release derives the immutable `v<version>` tag and `changelog/v<version>.md` path. An existing exact changelog must be committed; when absent, the command copies the template, opens `$EDITOR`, and asks `Y/n`. Cancelling keeps the draft without changing the version, tagging or publishing. Release writes the version to `package.json`, its lockfile and the `serakki` writer field of every tracked `game/*/project.json`, including the website project. Gameplay versions, revisions, schemas, media and built output are not rewritten. A missing tracked manifest stops before mutation; version/stamp failures reset the complete tracked checkout to its original HEAD before commit/tag. The root package manifest remains the application version source. Release commits the package files, project manifests and any new changelog using the unchanged changelog as the commit message; an unchanged retry adds no commit. Existing tags are never moved or repaired with different sources. The command atomically pushes `main` and the tag and dispatches Release on that tag; tag pushes alone do not start release work. GHA verifies package/lock versions and all tracked project writer stamps against the tag without changing any of them, before creating a release draft. It does not rerun or wait for source and platform checks. The command returns its exact run URL, or waits for the complete hosted result with `--wait`.

The canonical directory Build validates the authored game and schema before delivery. The hosted workflow stages installers directly in an unpublished GitHub Release draft and publishes normal releases, including development versions such as `v0.5.2-dev.1`, only after every build and platform package succeeds and the exact expected asset set is fully uploaded. Compiled applications and canonical game directories are temporary, run-scoped assets in the same unpublished source release draft. Native packaging downloads those exact handoffs. Publication admits the complete installer matrix, deletes only its own internal assets, and verifies exactly the installers remain before publishing; partial deletion is retryable. Release uses no Actions artifacts. Every platform for a game receives and embeds that game’s same final file bytes. Canonical game trees are temporary internal packaging inputs; GitHub Releases publish only application installers and portable binaries. Release asset names include the selected project directory and platform without a version suffix; this naming does not change the fixed bundled `game/default/` slot, metadata package identity, gameplay version or content hash. The source release retains every game's application distribution artifacts. The source release body is the unchanged tagged changelog and its title is the release ref alone. Hosted preflight rejects a missing changelog before building.
