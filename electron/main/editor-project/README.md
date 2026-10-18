# Editor persistence map

Desktop runs one backend-process in-memory Project Repository shared by UI, MCP and live CLI. Cloud runs the same repository in the browser document. Accepted memory snapshots are canonical; renderer Atoms, drafts, URLs, Build descriptors and Board state are projections. Both hosts persist the same `project.json` and declared typed media. [CONFIG.md](../../../CONFIG.md) owns layout and [VERSION.md](../../../VERSION.md) compatibility.

## Public owners

| Concern | Owner |
| --- | --- |
| Launcher catalog read and accepted mutation → reread settlement | [ProjectCatalogAtom](../../../src/project-authoring/atom/ProjectCatalogAtom.ts), [ProjectCatalogCommandAtom](../../../src/project-authoring/atom/ProjectCatalogCommandAtom.ts) |
| Project operations, failures, and state | [ProjectRepository](../../../src/project-authoring/service/ProjectRepository.ts) |
| Typed Start operations and serializable results | [ProjectDataServerFns](../../../src/project-authoring/serverfn/ProjectDataServerFns.ts), [ProjectServerFns](../../../src/project-authoring/serverfn/ProjectServerFns.ts), [EditorProjectTransport](../../../src/project-authoring/type/EditorProjectTransport.ts) |
| Client repository and payload admission | [createHttpProjectRepositoryFx](../../../src/project-authoring/fx/createHttpProjectRepositoryFx.ts), [ProjectPayloadSchema](../../../src/project-authoring/schema/ProjectPayloadSchema.ts) |
| Shared Electron/browser data composition | [HttpBackendLayer](../../../src/application-runtime/layer/HttpBackendLayer.ts) |
| Cloud portable repository and direct file transport | [createRemoteProjectRepositoryFx](../../../src/project-authoring/fx/createRemoteProjectRepositoryFx.ts), [readRemoteProjectFx](../../../src/project-authoring/fx/readRemoteProjectFx.ts), [RemoteFileSystem](../../../src/remote-filesystem/service/RemoteFileSystem.ts) |
| Physical desktop repository | [createFilesystemEditorProjectRepositoryFx](../../../src/project-authoring/filesystem/fx/createFilesystemEditorProjectRepositoryFx.ts) |
| Discovery and project lifecycle | [createLifecycleOperationsFx](../../../src/project-authoring/filesystem/fx/createLifecycleOperationsFx.ts) |
| Canonical config, Item, Resource and Notes mutations | [createMemoryProjectRepositoryFx](../../../src/project-authoring/fx/createMemoryProjectRepositoryFx.ts) |
| Native media preparation | [createCommitOperationsFx](../../../src/project-authoring/filesystem/fx/createCommitOperationsFx.ts) |
| Coalesced single-target autosave | [createProjectAutosaveFx](../../../src/project-authoring/fx/createProjectAutosaveFx.ts), [persistSnapshotFx](../../../src/snapshot-persistence/fx/persistSnapshotFx.ts) |
| Native target and atomic JSON publication | [persistFilesystemProjectSnapshotFx](../../../src/project-authoring/filesystem/fx/persistFilesystemProjectSnapshotFx.ts) |
| Projection, drafts, and replacement | [refreshEditorProjectFx](../../../src/authoring-session/fx/refreshEditorProjectFx.ts), [useEditorDraftSession](../../../src/authoring-session/ui/useEditorDraftSession.ts) |
| Snapshot-local search | [createEditorProjectSearchFx](../../../src/project-search/fx/createEditorProjectSearchFx.ts) |
| Upload and binary replacement | [EditorResourceFiles](../../../src/resource-authoring/service/EditorResourceFiles.ts), [withEditorResourceUploadsFx](../../../src/resource-authoring/fx/withEditorResourceUploadsFx.ts) |
| Versioned image/audio delivery | [ProjectResourceUrls](../../../src/project-resource/service/ProjectResourceUrls.ts), [EditorMediaHandler](../../../src/resource-delivery/server/EditorMediaHandler.ts) |
| Canonical resource URL projection and mounted presentation leases | [createProjectResourceUrlStoreFx](../../../src/authoring-session/fx/createProjectResourceUrlStoreFx.ts), [ResourceUrlSession](../../../src/authoring-session/ui/ResourceUrlSession.tsx) |
| Native dialogs and local export | [registerEditorProjectIpcFx](ipc/registerEditorProjectIpcFx.ts), [EditorProjectTransfer](../../../src/project-authoring/service/EditorProjectTransfer.ts), [EditorProjectDirectoryHost](../../../src/project-authoring/service/EditorProjectDirectoryHost.ts), [EditorBuildExport](../../../src/editor-build/service/EditorBuildExport.ts) |

These are behavior/lifecycle links. Prepared config and payload schemas are value contracts; HTTP types do not grant filesystem authority.

## Transport and ownership

TSS owns one listener. Start server functions call the captured repository also used by MCP and supported live CLI imports. Requests create neither another store nor another write semaphore. Source compilation stays independent of repository mutation serialization.

Desktop and cloud share ProjectRepository/EditorProjectHost CRUD, Notes, validation, revisions and Refresh. Source is admitted once on opening and replaced only through explicit Refresh; ordinary reads and edits use accepted memory. Desktop uses Start transport to its process-owned core. Cloud uses the same core directly and persists through the existing RemoteFileSystem, account-bound signed S3 operations and grant cache also used by cloud Game saves. Lazy media URLs retain that transport; bodies are never proxied through Neon. Native Build, file preparation, MCP, local events, dialogs and source transfers remain host capabilities.

Cloud discovery reads one complete `editor/projects/` inventory and uses its root-scoped media metadata while admitting the projects from that operation. The inventory is not retained across reads; already opened projects remain canonical memory. Previously unopened project snapshots use the existing signing batches of at most 64, with at most eight concurrent direct reads. Each read returns its own native Result; invalid keys, failed bodies, missing files and invalid snapshots remain project-local. Shared signing/admission failures, defects and cancellation fail the operation. Accepted snapshots are passed directly into admission without readback. Explicit Refresh reads its own fresh project snapshot and root inventory.

Each accepted mutation enqueues a complete portable snapshot, including Notes and resource metadata. Autosave coalesces pending values on a one-second cadence, writes changed media before the JSON and removes obsolete bodies afterward. The selected single target is native filesystem or Bunny S3. Failures retain the latest pending snapshot and retry after five seconds; status reads expose pending/error without waiting for persistence. One in-flight snapshot cannot acknowledge a newer pending value. The autosave scope is explicitly closed by its host; accepted background persistence survives ordinary route changes. There is no recovery store or secondary target.

Native import and source/build export capture their original renderer binding at IPC entry. Dialog selection runs outside backend admission; the selected repository/output operation rechecks that exact binding and active application revision under the shared backend permit. Accepted work settles before takeover. Source export acquires the source-transfer permit inside this admission, after the dialog, preserving one lock order with HTTP operations.

Mutations return serialized canonical payloads; clients validate and prepare them before publishing into the existing projection. Typed revision conflicts retain their reason. Domain UI consumes neither transport envelopes nor native paths.

Only the desktop local event port acquires a scoped SSE connection for project invalidations, optimization progress, MCP overview changes, and client Board requests/cancellation. Finite HTTP session readiness and ordinary data admission do not depend on that channel. Desktop singleton replacement rejects the obsolete client with 410. Cloud documents may coexist; Browser Studio uses no SSE or background replacement polling. Auth revocation (401) or an admitted-account mismatch (409) retires that document through [createBrowserAuthFx](../../../src/authentication/fx/createBrowserAuthFx.ts). A backend without `localEditor` registers no live/MCP/optimization functionality. Request/result IDs and client generations remain exact; results return over HTTP. Recovery rereads current state and never replays mutations. Backend work belongs to the application Scope.

MCP Board/Refresh retains the shared Save / Discard / Cancel decision, project/navigation checks, write admission, and canonical reread. Host shutdown stops request producers before Board release. Engine, Tick, Board state, and drafts remain client-owned.

## Repository and publication

The filesystem factory captures FileSystem and Path and keeps only catalog, paths and persisted-media identities. The shared memory core owns authored state and mutation serialization. Native operations combine host metadata with that exact snapshot rather than retaining a second Project. Conditional snapshot reads use opaque tokens tied to accepted Project objects. Commits and Refresh replace those objects even at the same revision; Notes-only writes do not. Tokens never cross HTTP or enter files.

The root catalog never mirrors authored identity. Invalid roots stay visible until explicitly dismissed. Dismissal and external-project deletion preserve files; explicit reopening restores a repaired root. Only explicit managed-project deletion removes its tree. Owned writes preserve .git and unrelated entries.

Native targets share editor.lock. They validate current write and obsolete deletion paths together, write changed media, serialize the complete snapshot, replace `project.json.pending` and rename it to `project.json`, then remove unreferenced media. A failed JSON replacement preserves the previous complete JSON and cleans its temporary file. Atomic JSON replacement does not provide rollback across media operations. Owned writes preserve unrelated entries. Notes mutations keep their existing independent timestamps; Item/config/resource deletion reconciles links in the common core. Hydration preserves shape-valid unresolved Note links for Missing presentation; editing Notes validates current links.

Ordinary saves acquire ProjectWriteAdmission, validate and publish accepted memory into the still-mounted project; persistence status confirms the later target write. Admitted persistence finishes after its initiating UI leaves; terminal navigation belongs only to that originating entity session. Late completion cannot redirect a successor.

Refresh drains admitted writes and source transfers, releases Board, rereads disk, discards drafts, publishes Project, then recreates Board. Replacement checks router state before admission. Navigation checks admission before and after draft decisions. Identity rename holds the same authority through its revision-pinned write and terminal navigation.

Dirty conflicts keep the original draft token. Retry asks against freshly read source; another race requires another confirmation. Failed Refresh preserves drafts. Notes retain dirty text/links when their row disappears from a collection without recreating deleted canonical Notes.

## Media and Build

Resources retain filename UIDs, semantic types and runtime version tokens; portable titles live in the snapshot inventory. Import creates fresh UIDs; replacement preserves identity and type. Ordinary JSON saves do not read unchanged media.

Desktop File imports use multipart uploads, bounded to 64 files. Desktop/CLI and browser imports share the same jSquash PNG/WebP-to-lossless-AVIF processing owner, with two Effect workers and central termination on cancellation. Browser preparation accepts byte-backed resources into the canonical memory repository and existing direct S3 autosave. The desktop backend stages prepared media and copies accepted content into one repository-owned staging directory. Runtime media can use these staged files before autosave finishes; retirement drains persistence before cleaning staging. Native paths do not cross data-client contracts. Ogg/Opus admission and bounded FFmpeg conversion retain their existing owners. Title-only edits enqueue the JSON without opening unchanged bodies.

The /api/media/editor route resolves exact JSON-encoded project/resource IDs and version. Stale versions reject before I/O. [serveResourceFx](../../../src/resource-delivery/fx/serveResourceFx.ts) streams the admitted contained regular file with semantic MIME, HEAD, and byte ranges. Replacement changes only that resource's URL; unrequested files stay unopened. Mounted presentation and Board retain separate resource URL sessions. Cloud sessions retain renewable MediaUrl capabilities with exact account/path/version identity; one document-owned [media access](../../../src/user-data/fx/createUserDataMediaAccessFx.ts) shares the one-hour account CDN grant using the existing [signed access](../../../src/signed-access/README.md) owner. Images, Pixi and audio acquire or renew it only when loading; grant renewal never reloads project data. Imported byte-backed blob previews keep their existing final-consumer revocation. Desktop continues using native media URLs.

Build saves the explicit output version without advancing authoring revision, flushes accepted memory to source, compiles that exact source, and writes pack.json and flat encoded-UID media into build/ incrementally. This compiled artifact is playable; the private Editor project is not. Snapshot resource metadata enters the pack; Notes and authoring-only fields are excluded. Oversized Artwork uses the source-hash-only cache. A failed Build retires its previous reusable descriptor. Reuse requires the exact accepted Project object; even same-revision Refresh invalidates it. Installation re-admits that object and verifies the built pack and media under serialization; export independently checks output revision/hash and copies only declared artifact files.

[BuildCommandAtoms](../../../src/editor-build/atom/BuildCommandAtoms.ts) holds one write admission through version save, canonical source publication and compilation; Refresh drains that whole intent. The [Build controller](../../../src/editor-build/ui/useEditorBuildController.ts) retains only authored version drafts until undo or canonical acknowledgement. Artifact presentation is pinned to its starting renderer revision, replacement generation and saved version; its actual compiled revision/version remain provenance of the built bytes. Matching renderer metadata never replaces native installation admission.

SFX optimization serializes repository access, processes one resource at a time, writes changed bodies, and publishes one Project. SSE reports progress to the existing process-lifetime command Atom. Build and Artwork conversion remain separate operations.

Supported CLI imports use the authenticated live endpoint and shared repository/transfer permit. Missing discovery or a dead process permits standalone import; a dispatched failure never falls back to a second writer. No watcher or external-write merge exists: finish external changes and explicitly Refresh.

## Impact

Likely affected: repository contracts, HTTP admission, invalidation/cancellation, catalog lifecycle, writes, authoring replacement, MCP mutations, Notes, Build, and source transfers.

Explicit non-impact: engine rules, Tick, Graph meaning, Pixi, installed-game save format, and independent Game resource/session lifecycle.

The [document route session](../../../src/application-shell/fx/createDocumentRouteSessionFx.ts) tracks Game and Editor route execution and retires route work before Board release. Embedded Editor examples use the same project/tool routes. The same [memory repository](../../../src/project-authoring/fx/createMemoryProjectRepositoryFx.ts) also serves the ephemeral [memory Editor Layer](../../../src/editor-entry/fx/createMemoryEditorLayerFx.ts) without a persistence target.
