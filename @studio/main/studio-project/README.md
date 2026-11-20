# Studio persistence map

Desktop runs one backend-process in-memory Project Repository shared by UI, MCP and live CLI. The public Studio demo runs the same repository in memory inside its own document. Accepted memory snapshots are canonical; renderer Atoms, drafts, URLs, Build descriptors and Board state are projections. The desktop repository persists `project.json` and declared typed media. Demo Export uses the same portable layout. This README owns the [portable project layout](#portable-project); the [Game Config contract](../../../@game/src/game-config/README.md) owns authored semantics and [version.md](../../../wiki/_internal/engineering/version.md) compatibility.

## Public owners

| Concern | Owner |
| --- | --- |
| Launcher catalog read and accepted mutation → reread settlement | [ProjectCatalogAtom](../../src/project-authoring/atom/ProjectCatalogAtom.ts), [ProjectCatalogCommandAtom](../../src/project-authoring/atom/ProjectCatalogCommandAtom.ts) |
| Project operations, failures, and state | [ProjectRepository](../../src/project-authoring/service/ProjectRepository.ts) |
| Typed Start operations and serializable results | [projectReadFn](../../src/project-authoring/serverfn/projectReadFn.ts), [projectBuildFn](../../src/project-authoring/serverfn/projectBuildFn.ts), [StudioProjectTransport](../../src/project-authoring/type/StudioProjectTransport.ts) |
| Client repository and payload admission | [createHttpProjectRepositoryFx](../../src/project-authoring/fx/createHttpProjectRepositoryFx.ts), [ProjectPayloadSchema](../../src/project-authoring/schema/ProjectPayloadSchema.ts) |
| Electron data composition | [HttpBackendLayer](../../src/application-runtime/layer/HttpBackendLayer.ts) |
| Physical desktop repository | [createFilesystemStudioProjectRepositoryFx](../../src/project-authoring/fx/createFilesystemStudioProjectRepositoryFx.ts) |
| Discovery and project lifecycle | [createLifecycleOperationsFx](../../src/project-authoring/fx/createLifecycleOperationsFx.ts) |
| Canonical config, Item, Resource and Notes mutations | [createMemoryProjectRepositoryFx](../../src/project-authoring/fx/createMemoryProjectRepositoryFx.ts) |
| Native media preparation and Optimize | [createCommitOperationsFx](../../src/project-authoring/fx/createCommitOperationsFx.ts) |
| Coalesced single-target autosave | [createProjectAutosaveFx](../../src/project-authoring/fx/createProjectAutosaveFx.ts), [persistSnapshotFx](../../../@game/src/snapshot-persistence/fx/persistSnapshotFx.ts) |
| Native target and atomic JSON publication | [persistFilesystemProjectSnapshotFx](../../src/project-authoring/fx/persistFilesystemProjectSnapshotFx.ts) |
| Projection, drafts, and replacement | [refreshStudioProjectFx](../../src/authoring-session/fx/refreshStudioProjectFx.ts), [useStudioDraftSession](../../src/authoring-session/ui/useStudioDraftSession.ts) |
| Material/Atmosphere routed entry draft and accepted Save/Delete settlement | [useStudioCatalogEntryDraft](../../src/authoring-session/ui/useStudioCatalogEntryDraft.ts) |
| Snapshot-local search | [createStudioProjectSearchFx](../../src/project-search/fx/createStudioProjectSearchFx.ts) |
| Upload and binary replacement | [StudioResourceFiles](../../src/resource-authoring/service/StudioResourceFiles.ts), [withStudioResourceUploadsFx](../../src/resource-authoring/fx/withStudioResourceUploadsFx.ts) |
| Versioned image/audio delivery | [ProjectResourceUrls](../../src/project-resource/service/ProjectResourceUrls.ts), [handleStudioMediaFn](../../src/resource-delivery/handler/handleStudioMediaFn.ts) |
| Canonical resource URL projection and mounted presentation leases | [createProjectResourceUrlStoreFx](../../src/authoring-session/fx/createProjectResourceUrlStoreFx.ts), [ProjectResourceUrlProvider](../../src/authoring-session/ui/ProjectResourceUrlProvider.tsx) |
| Native source import and directory dialogs | [registerStudioProjectIpcFx](ipc/registerStudioProjectIpcFx.ts), [StudioProjectTransfer](../../src/project-authoring/service/StudioProjectTransfer.ts), [StudioProjectDirectoryHost](../../src/project-authoring/service/StudioProjectDirectoryHost.ts) |
| Shared source Export and browser target | [exportStudioProjectFx](../../src/project-authoring/fx/exportStudioProjectFx.ts), [ProjectExport](../../src/project-authoring/ui/ProjectExport.tsx), [useDirectoryPicker](../../../@studio/src/browser/ui/useDirectoryPicker.ts) |
| Shared directory save lifecycle and writer | [useDirectorySaveController](../../../@studio/src/browser/ui/useDirectorySaveController.ts), [saveDirectoryFx](../../../@studio/src/browser/fx/saveDirectoryFx.ts), [saveStudioBuildFx](../../src/studio-build/fx/saveStudioBuildFx.ts) |

These are behavior/lifecycle links. Prepared config and payload schemas are value contracts; HTTP types do not grant filesystem authority.

## Transport and ownership

TSS owns one listener. Start server functions call the captured repository also used by MCP and live CLI media operations. Requests create neither another store nor another write semaphore. Source compilation stays independent of repository mutation serialization. Live CLI Artwork replacement checks the open project and authoring token under the repository publication permit before reading the native source. It returns the accepted token after replacement and Optimize settlement.

Desktop uses ProjectRepository/StudioProjectHost for CRUD, Notes, validation, revisions and Refresh. Source is admitted once on opening and replaced only through explicit Refresh; ordinary reads and edits use accepted memory. Desktop uses Start transport to its process-owned core. Native directory Build, file preparation, MCP, local events, dialogs and source transfers remain host capabilities. Demo Studio keeps transient media in memory and can Export it. Desktop Build Save as shares that directory writer.

Each accepted mutation enqueues a complete portable snapshot, including Notes and resource metadata. Autosave coalesces pending values on a one-second cadence, writes changed media before the JSON and removes obsolete bodies afterward. The desktop autosave target is the native filesystem. An isolated typed persistence failure retains the latest pending snapshot and retries after five seconds; status reads expose pending/error without waiting for persistence. A background flush with defects, storage interruption or a mixed Cause stops the writer; that failure remains observable at retirement even if the final flush succeeds. Close stops admission, joins the writer and drains the latest accepted snapshots through caller cancellation; the final attempt remains best-effort only for an isolated typed failure. Original and pack writes retain separate acknowledgements: a failed pack retry skips a confirmed original. One in-flight snapshot cannot acknowledge a newer pending value. The autosave scope is explicitly closed by its host; accepted background persistence survives ordinary route changes. There is no recovery store or secondary target.

Native import captures its original renderer binding at IPC entry. Dialog selection runs outside backend admission; the selected repository/output operation rechecks that exact binding and active application revision under the shared backend permit. Accepted work settles before takeover. Source Export and Build Save as use the shared renderer flow described below.

Mutations return serialized canonical payloads; clients validate and prepare them before publishing into the existing projection. Item/config commits carry the complete prepared resource metadata with their config and revision, never media bodies; revision-ordered publication applies them together. Typed revision conflicts retain their reason. Domain UI consumes neither transport envelopes nor native paths.

Only the desktop local event port acquires a scoped SSE connection for project invalidations, MCP overview changes, and client Board requests/cancellation. Finite HTTP session readiness and ordinary data admission do not depend on that channel. Desktop singleton replacement rejects the obsolete client with 410. The demo has no live/MCP channel. Request/result IDs and client generations remain exact; results return over HTTP. Recovery rereads current state and never replays mutations. Backend work belongs to the application Scope.

MCP Board/Refresh retains the shared Save / Discard / Cancel decision, project/navigation checks, write admission, and canonical reread. Host shutdown stops request producers before Board release. Engine, Tick, Board state, and drafts remain client-owned.

## Repository and publication

UID rules: [game-config README](../../../@game/src/game-config/README.md#identity-and-references). External project, transport and publication identities remain opaque strings. Studio drafts use their current Project projection; direct new-entity entry can perform an ordinary Project read. Repository commits validate canonical ownership, and create-only Item writes refuse an existing Item UID under the write permit. UID generation itself publishes no Project and writes no files.

The filesystem factory captures FileSystem and Path and keeps only catalog, paths and persisted-media identities. The shared memory core owns authored state and mutation serialization. Native operations combine host metadata with that exact snapshot rather than retaining a second Project. Conditional snapshot reads use opaque tokens tied to accepted Project objects; changed results capture the canonical source root alongside the detached Project under the same operation permit. MCP `project()` exposes that root as native discovery metadata, outside portable payloads. Commits and Refresh replace those objects even at the same revision. Authoring tokens also account for Notes-only writes and travel in MCP and authorized live CLI requests and responses. Tokens stay outside project files.

Single-Item writes parse and detach the submitted Item in the memory core. [`prepareProjectItemUpsertFx`](../../src/project-authoring/fx/prepareProjectItemUpsertFx.ts) builds a fresh Config/catalog while sharing admitted immutable peer definitions and Config sections; its transient record preserves canonical key enumeration and reserved-key omission. All existing cross-definition and resource guards retain their order before publication. Whole-Config field ordering belongs to [`normalizeGameConfigFn`](../../../@game/src/game-config/fn/normalizeGameConfigFn.ts) at serialization, never to an individual Save path. [`cloneProjectFn`](../../src/project-authoring/fn/cloneProjectFn.ts) and [`projectCommitFn`](../../src/project-authoring/fn/projectCommitFn.ts) still detach outward reads and commits; sharing never borrows a mutable form or transport input.

The root catalog never mirrors authored identity. Under its existing lock, catalog publication writes `projects.json.pending` and renames it to `projects.json`; a partial write or rejected rename preserves the previous registry, including external roots. Failed publication attempts pending-file cleanup and retains its full Cause. Accepted publication settles the file and local catalog together through cancellation; cancellation before admission performs no write. Invalid roots stay visible until explicitly dismissed. An unavailable external root stays registered as an invalid candidate; listing retries its admission when the folder returns. Dismissal and external-project deletion preserve files; explicit reopening restores a repaired root. Only explicit managed-project deletion removes its tree. Owned writes preserve .git and unrelated entries.

Native targets share studio.lock. They validate current write and obsolete deletion paths together, write changed media, serialize the complete snapshot, replace `project.json.pending` and rename it to `project.json`, then remove unreferenced media. A failed JSON replacement preserves the previous complete JSON and attempts temporary-file cleanup. A cleanup failure remains in the full publication Cause; a later successful attempt removes the pending file. Atomic JSON replacement does not provide rollback across media operations. Owned writes preserve unrelated entries. Notes mutations keep their existing independent timestamps; Item/config/resource deletion reconciles links in the common core. `deleteResourcesFx` checks the complete selected resource set and usage projection once, then publishes one snapshot with all matching Note/audio links and media sources removed. The single-resource operation uses that same batch owner; transport and MCP do not loop independent writes. Hydration preserves shape-valid unresolved Note links for Missing presentation; editing Notes validates current links.

Ordinary saves acquire ProjectWriteAdmission, validate and publish accepted memory into the still-mounted project; persistence status confirms the later target write. Before each external-target persistence attempt, autosave requires the admitted project file to be accessible; an unavailable or empty returned folder retains the pending snapshot and error without recreating the source. Restoring that source lets the existing retry persist the newest accepted snapshot. Admitted persistence finishes after its initiating UI leaves; terminal navigation belongs only to that originating entity session. Late completion cannot redirect a successor.

Refresh drains admitted writes and source transfers, releases Board, rereads disk, discards drafts, publishes Project, then recreates Board. Replacement checks router state before admission. Navigation checks admission before and after draft decisions. Identity rename holds the same authority through its revision-pinned write and terminal navigation.

Dirty conflicts keep the original draft token. Retry asks against freshly read source; another race requires another confirmation. Failed Refresh preserves drafts. Notes retain dirty text/links when their row disappears from a collection without recreating deleted canonical Notes.

## Portable project

A project is one directly versionable directory:

```text
project.json
artwork/<uid>.avif
artwork/<uid>.pack.avif
image/<uid>.avif
image/<uid>.pack.avif
material/<uid>.bin
music/<uid>.ogg
sfx/<uid>.ogg
```

- [`ProjectSchema`](../../src/game-config-source/schema/ProjectSchema.ts) owns `project.json` as the complete strict snapshot: writer stamp, revision, output `version`, `config`, resource inventory and Notes.
- There are no separate game, Item, Note or resource-metadata JSON files; generated `schema.json` is tooling, not a project file. Only the current format is read.
- Project identity derives from `config.meta.id`.
- Projects support ordinary files and directories only; symlinks anywhere, including a linked root, are unsupported.
- Game never opens this private format; Build creates the separate compiled pack ([Game Config contract](../../../@game/src/game-config/README.md#compile-and-build)).

### One writer and external edits

- A desktop project has one writer. Prefer Studio, MCP and supported CLI imports.
- For external file edits: stop Studio/MCP/CLI writes, finish the changes, then explicitly Refresh (Studio or MCP `refresh_project`). Closing and reopening alone may reuse process-owned state.
- Refresh rereads source, resources and Notes, discards drafts and save errors, and resets Board even at an unchanged revision. It never watches files, merges or undoes interrupted writes.
- External edits must preserve `meta.id`.
- CLI Artwork/Image import is the supported exception: it uses the running Studio's authenticated live endpoint and shared repository permit, commits through that repository and publishes to the mounted Studio and MCP without hard Refresh or discarding drafts, whether or not MCP is enabled. Without discovery or a live process it imports standalone; a dispatched failure never falls back to a second writer.
- Build, Install, Refresh and project exit drain pending persistence for the selected project; host retirement drains all projects.
- A killed process can lose pending autosave work; there is no recovery copy or multi-writer synchronization.

### Output version

- `project.json.version` is `{ major, minor, suffix? }`, the last manually chosen game output version; [`VersionPartsSchema`](../../src/game-version/schema/VersionPartsSchema.ts) owns its shape. Fresh projects start at 1.0.
- Build saves valid version settings before compiling, without changing authoring revision or Board; they persist on failure.
- Authors decide compatibility; there is no content diff or automatic bump.

### Notes

- Notes live once by Note ID in `project.json.notes`: Markdown, ordering/freshness timestamps and optional unique `itemUids` and `resourceUids` (missing arrays normalize to `[]`).
- A Note is globally unlinked only when both arrays are empty.
- Create and edit validate links against the open project and are guarded by `expectedUpdatedAtMs`.
- Item deletion strips its UID and resource deletion removes affected resource UIDs in the same commit, keeping the Note and advancing its freshness.
- Timestamps are whole milliseconds up to `8640000000000000`; new freshness exceeds every existing timestamp, and exhaustion rejects before any change.
- Notes are portable but do not change authoring revision and never enter Build output.
- The live Studio Board is ephemeral; use Git to version the project.

## Draft lifecycle

- Item, Project, Space, playlist, Group, Counter, cursor, visual-resource, audio metadata and Notes drafts share one policy.
- Pristine forms follow published source; dirty or pending forms keep local values and their original write token.
- Known deletion disables Save and keeps unsaved values with an unavailable notice.
- A revision conflict reads fresh source and asks Cancel / Save. Cancel keeps the draft and token; Save retries only against that confirmed snapshot.
- Item, Space, playlists and Notes replace the edited entry; Project applies only its changed fields to fresh config. Missing identities are never recreated.
- Failed writes keep the draft. Late completion from a discarded or replaced session never clears a new draft or navigates.
- A dirty Note stays visible when an external change removes it from the current list; scoped disappearance differs from deletion.

## Studio Board session

- The Studio Board runs a temporary Game; it never writes the project or player preferences.
- Its Space selector rebuilds the viewed instance from the selected definition, preserving instance identity.
- Its time control retimes only the temporary Runtime, preserving timers and mode; it never edits `start.time`.
- Its language select previews translations locally and resets on leaving the view.
- Session Reset restores the saved project's startup configuration.

## Media and Build

Resources retain filename UIDs, semantic types and runtime version tokens; portable titles live in the snapshot inventory. Import creates fresh UIDs; replacement preserves identity and type. Visuals require both `<uid>.avif` and `<uid>.pack.avif`; runtime `pack: { size, version }` metadata does not enter portable JSON. Source admission checks both paths and their portable aliases without decoding bodies. Source export and deletion include both. Ordinary JSON saves do not read unchanged media.

Material Save prepares ordinary generated AVIF/f16 bytes in numeric `<uid>.bin` resources and `Material.baked` geometry before core publication through [prepareProjectMaterialsFx](../../src/project-authoring/fx/prepareProjectMaterialsFx.ts). A changed pixel recipe or source-pack version rebakes dependent Materials; uniform-only edits retain prepared files. Native preparation stages new bodies below the existing repository-owned staging root so the accepted revision can be served before autosave reaches the project tree. Failed/interrupted preparation leaves the previous accepted state active. Rebaking preserves retained channels; removal retires the resource and a later addition receives a new UID. The channel owns decoding, so filenames contain no codec or channel semantics. Export and Build copy the existing files through their normal resource paths; neither generates pixels. Resource contract: [generated bake resources](../../../@game/src/game-config/README.md#generated-bake-resources).

Desktop File imports use multipart uploads, bounded to 64 files. Desktop and CLI imports share the same jSquash PNG/WebP-to-lossless-AVIF processing owner, with two Effect workers and central termination on cancellation. The desktop backend stages prepared media and copies accepted content into one repository-owned staging directory. Runtime media can use these staged files before autosave finishes; retirement drains persistence before cleaning staging. Native paths do not cross data-client contracts. Manual Electron audio import decodes natively in the renderer and uses the scoped Effect RPC browser worker for silent-edge trimming and libopus encoding before upload. The native backend only admits prepared Ogg/Opus headers. CLI import accepts Artwork/Image only. Title-only edits enqueue the JSON without opening unchanged bodies.

Import and replacement first accept identical original and pack bytes, then attempt optimization without undoing the source on failure. **Optimize** independently reads the original and overwrites only the pack using [optimizeVisualResourceFx](../../src/game-config-resource/fx/optimizeVisualResourceFx.ts): oversized Artwork is reduced to 512px; small Artwork and all Images keep exact source bytes. It compares neither the existing pack nor output size. Native Optimize stages its completed pack under the repository lifetime before accepted publication, so preview delivery never waits for autosave. The repository guards source version at commit so late optimization cannot replace a newer source's pack. Artwork/Image Overview previews the original and current pack side by side; its pack-local Optimize action regenerates the derivative. Authors own visual inspection; there is no durable source/pack proof, policy invalidation or cross-body crash recovery.

The /api/media/studio route resolves exact JSON-encoded project/resource IDs, optional `body=pack`, and the selected body's version. Stale repository versions reject before file access. Native autosave publishes each media body by atomic rename. [serveResourceFx](../../../@game/src/resource-delivery/fx/serveResourceFx.ts) verifies a canonical disk body's version on the opened file and streams from that same descriptor with semantic MIME, HEAD, and byte ranges. Replacement changes only that resource's URL; unrequested files stay unopened. Mounted presentation and Board retain separate resource URL sessions.

Build saves the explicit output version without advancing authoring revision, flushes accepted memory to source, compiles that exact source, and writes pack.json and flat encoded-UID media into build/ incrementally. This compiled artifact is playable; the private Studio project is not. Snapshot resource metadata enters the pack; Notes and authoring-only fields are excluded. Build copies each required visual pack into its flat `.avif` output without image processing or original fallback; audio remains unchanged. A failed Build retires its previous reusable descriptor. Before preparing the read lock, native artifact reads require an available project root; an already unavailable root is rejected without creating it. Artifact and consumer failures recover only an isolated typed rejection; mixed Causes, defects and interruption retain their complete evidence. Reuse requires the exact accepted Project object; even same-revision Refresh invalidates it. Native Build results expose compiled pack metadata, selected source-body versions and known output hashes.

The **Export** workspace runs one renderer source-export flow in Studio. Its browser picker precedes async preparation. [exportStudioProjectFx](../../src/project-authoring/fx/exportStudioProjectFx.ts) captures the accepted config, output version, every Note and all media identities. It preserves typed source paths, originals, prepared visual siblings and every audio body, with no compilation or gameplay-resource selection. Resource URL sessions pin native HTTP or the demo’s static/temporary sources; accepted staged/blob media needs no autosave durability wait. The operation checks portable shape, names, lengths and current snapshot/Notes before writing project.json last. Its modal owns progress and abort; retirement aborts the operation and cleanup finishes before settlement. Failed/aborted work removes only its own directory; failed cleanup remains visible as failure. Build Save as consumes prepared configuration and selected body versions through the same picker, progress/cancellation lifecycle and directory writer. It streams each body once while computing SHA-256, verifies known native media hashes, then writes pack.json with the actual hashes last. Project and selected-body freshness are checked through settlement; URL sessions outlive streams and cleanup. No native source-export or Save-as IPC remains.

- Export backs up unfinished work: it checks source shape, paths, lengths and snapshot consistency, but gameplay semantic/reference errors never block it.
- Export retains every Note, every original, each visual pack sibling and all Music/SFX, including unused tracks, under their typed paths and exact bytes.
- Export and Save as write into one fresh child directory and never overwrite an existing destination; retry creates a new one.
- Runtime paths, media URLs, credentials, `.git`, prior `build/` output and unrelated files never enter an Export.
- Reopen an exported folder in Studio to continue editing; import a Save-as game directory in Game.
- Build updates differing output files and removes stale ones; a failure can leave incomplete output, with no rollback.
- Run one Build per project at a time; Build takes no project write lock and changes no authoring data or Board lifecycle.

[BuildCommandAtoms](../../src/studio-build/atom/BuildCommandAtoms.ts) holds one write admission through version save, canonical source publication and compilation; Refresh drains that whole intent. The [Build controller](../../src/studio-build/ui/useStudioBuildController.ts) retains only authored version drafts until undo or canonical acknowledgement. Artifact presentation is pinned to its starting renderer revision, replacement generation and saved version; its actual compiled revision/version remain provenance of the built bytes. Reset clears only the settled renderer Build result and dismissed diagnostics, preserving saved output settings and native files. It refuses during an admitted Build or Save-as; the next Build starts a fresh result. Acknowledging a successful Save as uses that same Reset.


## Impact

Likely affected: repository contracts, HTTP admission, invalidation/cancellation, catalog lifecycle, writes, authoring replacement, MCP mutations, Notes, Build, and source transfers.

Explicit non-impact: engine rules, Tick, Graph meaning, Three.js, installed-game save format, and independent Game resource/session lifecycle.

The [document route session](../../src/application-shell/fx/createDocumentRouteSessionFx.ts) tracks Studio project and Board route execution and retires route work before Board release. Embedded Studio examples use the same project/tool routes. The same [memory repository](../../src/project-authoring/fx/createMemoryProjectRepositoryFx.ts) also serves the ephemeral [Web memory Studio host](../../../@web/src/studio-demo/fx/createMemoryStudioLayerFx.ts) without a persistence target.
