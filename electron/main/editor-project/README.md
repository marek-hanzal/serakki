# Editor persistence map

Desktop uses one application backend or standalone Node CLI process to own the physical Project Repository. Cloud uses the document-owned remote repository over the same portable tree in Bunny S3. The portable tree is canonical; renderer Atoms, drafts, resource URLs, Build descriptors, and Board state are projections. [CONFIG.md](../../../CONFIG.md) owns portable layout and authoring semantics; [VERSION.md](../../../VERSION.md) owns compatibility.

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
| Config, Item, and Resource commits | [createCommitOperationsFx](../../../src/project-authoring/filesystem/fx/createCommitOperationsFx.ts) |
| Ordered file writes | [writeProjectFileSetFx](../../../src/project-authoring/filesystem/fx/writeProjectFileSetFx.ts) |
| Projection, drafts, and replacement | [refreshEditorProjectFx](../../../src/authoring-session/fx/refreshEditorProjectFx.ts), [useEditorDraftSession](../../../src/authoring-session/ui/useEditorDraftSession.ts) |
| Snapshot-local search | [createEditorProjectSearchFx](../../../src/project-search/fx/createEditorProjectSearchFx.ts) |
| Upload and binary replacement | [EditorResourceFiles](../../../src/resource-authoring/service/EditorResourceFiles.ts), [withEditorResourceUploadsFx](../../../src/resource-authoring/fx/withEditorResourceUploadsFx.ts) |
| Versioned image/audio delivery | [ProjectResourceUrls](../../../src/project-resource/service/ProjectResourceUrls.ts), [EditorMediaHandler](../../../src/resource-delivery/server/EditorMediaHandler.ts) |
| Canonical resource URL projection and mounted presentation leases | [createProjectResourceUrlStoreFx](../../../src/authoring-session/fx/createProjectResourceUrlStoreFx.ts), [ResourceUrlSession](../../../src/authoring-session/ui/ResourceUrlSession.tsx) |
| Native dialogs and local export | [registerEditorProjectIpcFx](ipc/registerEditorProjectIpcFx.ts), [EditorProjectTransfer](../../../src/project-authoring/service/EditorProjectTransfer.ts), [EditorProjectDirectoryHost](../../../src/project-authoring/service/EditorProjectDirectoryHost.ts), [EditorBuildExport](../../../src/editor-build/service/EditorBuildExport.ts) |

These are behavior/lifecycle links. Prepared config and payload schemas are value contracts; HTTP types do not grant filesystem authority.

## Transport and ownership

TSS owns one listener. Start server functions call the captured repository also used by MCP and supported live CLI imports. Requests create neither another store nor another write semaphore. Source compilation stays independent of repository mutation serialization.

Desktop and cloud share the ProjectRepository/EditorProjectHost capabilities for CRUD, Notes and Refresh. Desktop uses Start transport; cloud applies ordinary portable file operations directly through signed S3 grants. API signing carries metadata only. Cloud URLs for lazy resources request a fresh signed redirect when consumed; media bodies are never proxied. Transient memory repositories validate each remote mutation, with no retained second project truth. LocalLayer additionally supplies native Build, uploads and replacement. Desktop additionally selects a local event port, MCP and SFX optimization. Browser Studio omits those capabilities; the landing demo uses its temporary memory repository. Native dialogs, opening folders, and exporting into a selected local directory remain optional host capabilities. UI checks each method's availability. Absent integrations do not acquire listeners or silently install native defaults.

`listNotesFx` retains the common Notes lifecycle. Desktop reads its accepted repository state; cloud resolves the live project identity and writer major, then reads only `notes/` bodies through the existing file batch. It does not load Items, resource metadata or compile config. Desktop open/Refresh, full cloud project reads and narrow cloud Notes reads share [parseNoteFileFx](../../../src/project-note/fx/parseNoteFileFx.ts) for canonical filename identity and portable-body validation. Cloud Notes reads remain fresh without another cache; Notes writes still use the full project mutation boundary to validate links.

Item upserts share [prepareProjectItemUpsertFx](../../../src/project-authoring/fx/prepareProjectItemUpsertFx.ts) through the desktop and memory repositories. Cloud still admits fresh source and the complete portable target set, but persists only the changed Item followed by `project.json`. Both PUTs must succeed before returning the validated commit; there is no post-write readback. A failed marker leaves the already-written Item in place and rejects the operation. Other mutations retain their current persistence and reread flow.

Native import and source/build export capture their original renderer binding at IPC entry. Dialog selection runs outside backend admission; the selected repository/output operation rechecks that exact binding and active application revision under the shared backend permit. Accepted work settles before takeover. Source export acquires the source-transfer permit inside this admission, after the dialog, preserving one lock order with HTTP operations.

Mutations return serialized canonical payloads; clients validate and prepare them before publishing into the existing projection. Typed revision conflicts retain their reason. Domain UI consumes neither transport envelopes nor native paths.

Only the desktop local event port acquires a scoped SSE connection for project invalidations, optimization progress, MCP overview changes, and client Board requests/cancellation. Finite HTTP session readiness and ordinary data admission do not depend on that channel. Browser Studio uses no SSE or background replacement polling; a replaced browser session discovers 410 on its next finite request. A backend without `localEditor` registers no live/MCP/optimization functionality. Request/result IDs and client generations remain exact; results return over HTTP. Recovery rereads current state and never replays mutations. Backend work belongs to the application Scope.

MCP Board/Refresh retains the shared Save / Discard / Cancel decision, project/navigation checks, write admission, and canonical reread. Host shutdown stops request producers before Board release. Engine, Tick, Board state, and drafts remain client-owned.

## Repository and publication

The filesystem factory captures its host's FileSystem and Path. It owns root registration, accepted project state, operation serialization, and Project/Note/Build operations. Conditional snapshot reads use opaque tokens tied to accepted Project objects. Commits and Refresh replace those objects even at the same revision; Notes-only writes do not. Tokens never cross HTTP or enter files.

The root catalog never mirrors authored identity. Invalid roots stay visible until explicitly dismissed. Dismissal and external-project deletion preserve files; explicit reopening restores a repaired root. Only explicit managed-project deletion removes its tree. Owned writes preserve .git and unrelated entries.

Writers share editor.lock and apply a validated plan in order: validate, plan changed writes/removals, write, remove, verify metadata, publish Project. Revision exhaustion rejects before file changes. Regular entries are supported; symlinks are not. Current-tree writes remain best effort without aggregate rollback. Item/config and resource deletion reconcile Note links in the same plan.

Ordinary saves acquire ProjectWriteAdmission, commit, and publish into the still-mounted project. Admitted persistence finishes after its initiating UI leaves; terminal navigation belongs only to that originating entity session. Late completion cannot redirect a successor.

Refresh drains admitted writes and source transfers, releases Board, rereads disk, discards drafts, publishes Project, then recreates Board. Replacement checks router state before admission. Navigation checks admission before and after draft decisions. Identity rename holds the same authority through its revision-pinned write and terminal navigation.

Dirty conflicts keep the original draft token. Retry asks against freshly read source; another race requires another confirmation. Failed Refresh preserves drafts. Notes retain dirty text/links when their row disappears from a collection without recreating deleted canonical Notes.

## Media and Build

Resources retain filename UIDs, semantic types, version tokens, and adjacent title sidecars. Import creates fresh UIDs; replacement preserves identity and type. Ordinary JSON saves do not read unchanged media.

Desktop File imports use multipart uploads. The backend streams temporary files into existing preparation/commit operations and cleans them after settlement. Native paths do not cross data-client contracts. Ogg/Opus admission and bounded FFmpeg conversion retain their existing owners. Title-only edits change only the sidecar.

The /api/media/editor route resolves exact JSON-encoded project/resource IDs and version. Stale versions reject before I/O. [serveResourceFx](../../../src/resource-delivery/fx/serveResourceFx.ts) streams the admitted contained regular file with semantic MIME, HEAD, and byte ranges. Replacement changes only that resource's URL; unrequested files stay unopened. Mounted presentation and Board retain separate resource URL sessions.

Build saves the explicit output version without advancing authoring revision, compiles saved source, and writes pack.json and flat encoded-UID media into build/ incrementally. This compiled artifact is playable; the private Editor project is not. Resource title sidecars are embedded in the pack, and source fragments/schema/Notes are excluded. Oversized Artwork uses the source-hash-only cache. A failed Build retires its previous reusable descriptor. Reuse requires the exact accepted Project object; even same-revision Refresh invalidates it. Installation re-admits that object and verifies the built pack and media under serialization; export independently checks output revision/hash and copies only declared artifact files.

SFX optimization serializes repository access, processes one resource at a time, writes changed bodies, and publishes one Project. SSE reports progress to the existing process-lifetime command Atom. Build and Artwork conversion remain separate operations.

Supported CLI imports use the authenticated live endpoint and shared repository/transfer permit. Missing discovery or a dead process permits standalone import; a dispatched failure never falls back to a second writer. No watcher or external-write merge exists: finish external changes and explicitly Refresh.

## Impact

Likely affected: repository contracts, HTTP admission, invalidation/cancellation, catalog lifecycle, writes, authoring replacement, MCP mutations, Notes, Build, and source transfers.

Explicit non-impact: engine rules, Tick, Graph meaning, Pixi, installed-game save format, and independent Game resource/session lifecycle.

The [document route session](../../../src/application-shell/fx/createDocumentRouteSessionFx.ts) tracks Game and Editor route execution and retires route work before Board release. Embedded Editor examples use the same project/tool routes. The [memory repository](../../../src/project-authoring/fx/createMemoryProjectRepositoryFx.ts) and [memory Editor Layer](../../../src/editor-entry/fx/createMemoryEditorLayerFx.ts) remain host alternatives for embedded examples, reusing canonical authoring/lifecycle policies.
