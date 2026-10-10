# Editor persistence map

One GUI Electron main or Node CLI process owns the physical Editor project repository. The portable current tree is canonical; renderer Atoms, form drafts, versioned Resource URLs, Build descriptors and the Editor Board are projections.

[`CONFIG.md`](../../../CONFIG.md) owns portable layout and authoring semantics. [`VERSION.md`](../../../VERSION.md) owns external payload compatibility. This README maps ownership, I/O and replacement lifecycle.

## Boundaries

| Concern | Owner | Start at |
| --- | --- | --- |
| Project model, failures and repository contract | `src/project-authoring` | [`../../../src/project-authoring/service/ProjectRepository.ts`](../../../src/project-authoring/service/ProjectRepository.ts) |
| Pure renderer/main transport contract | `electron/contract/editor` | [`../../contract/editor/EditorProjectTransport.ts`](../../contract/editor/EditorProjectTransport.ts) |
| Renderer repository proxy and response validation | `src/project-authoring` | [`../../../src/project-authoring/fx/createElectronProjectRepositoryFx.ts`](../../../src/project-authoring/fx/createElectronProjectRepositoryFx.ts) |
| Renderer native synchronization, source transfer and project directories | `src/project-authoring` | [`EditorProjectHost`](../../../src/project-authoring/service/EditorProjectHost.ts), [`EditorProjectTransfer`](../../../src/project-authoring/service/EditorProjectTransfer.ts), [`EditorProjectDirectories`](../../../src/project-authoring/service/EditorProjectDirectories.ts) |
| Resource import, native source paths, SFX optimization, artifact export and MCP client | Their semantic renderer capabilities | [`EditorResourceFiles`](../../../src/resource-authoring/service/EditorResourceFiles.ts), [`EditorResourceSourcePath`](../../../src/resource-authoring/service/EditorResourceSourcePath.ts), [`EditorResourceOptimization`](../../../src/resource-authoring/service/EditorResourceOptimization.ts), [`../../../src/editor-build/service/EditorBuildExport.ts`](../../../src/editor-build/service/EditorBuildExport.ts), [`../../../src/authoring-mcp/service/EditorMcp.ts`](../../../src/authoring-mcp/service/EditorMcp.ts) |
| Filesystem repository composition | `src/project-authoring/filesystem` | [`../../../src/project-authoring/filesystem/fx/createFilesystemEditorProjectRepositoryFx.ts`](../../../src/project-authoring/filesystem/fx/createFilesystemEditorProjectRepositoryFx.ts) |
| Discovery, create/open/refresh/delete | `src/project-authoring/filesystem` | [`../../../src/project-authoring/filesystem/fx/createLifecycleOperationsFx.ts`](../../../src/project-authoring/filesystem/fx/createLifecycleOperationsFx.ts) |
| Config, Item and Resource commits | `src/project-authoring/filesystem` | [`../../../src/project-authoring/filesystem/fx/createCommitOperationsFx.ts`](../../../src/project-authoring/filesystem/fx/createCommitOperationsFx.ts) |
| Notes and Build | Their `src/*` contracts plus Project Authoring filesystem operations | `src/project-authoring/filesystem/fx/create*OperationsFx.ts` |
| Ordered current-tree writes | `src/project-authoring/filesystem` + mechanical `filesystem-write` | [`../../../src/project-authoring/filesystem/fx/writeProjectFileSetFx.ts`](../../../src/project-authoring/filesystem/fx/writeProjectFileSetFx.ts) |
| IPC authorization and dispatch | `electron/main/editor-project` | [`ipc/registerEditorProjectIpcFx.ts`](ipc/registerEditorProjectIpcFx.ts) |
| Mounted renderer projection, draft lifetime and replacement guard | `src/authoring-session` | [`../../../src/authoring-session/fx/refreshEditorProjectFx.ts`](../../../src/authoring-session/fx/refreshEditorProjectFx.ts), [`../../../src/authoring-session/ui/useEditorDraftSession.ts`](../../../src/authoring-session/ui/useEditorDraftSession.ts) |
| Snapshot-local renderer catalog search | `src/project-search` | [`../../../src/project-search/fx/createEditorProjectSearchFx.ts`](../../../src/project-search/fx/createEditorProjectSearchFx.ts) |

`EditorProjectProvider` owns one search capability per exact published `Project` object. Replacement, including same-revision Refresh, replaces that capability without a revision counter or retained registry. Each catalog/term vocabulary acquires Fuse lazily on its first nonempty query. Item lists and reference pickers share the title-ordered Item corpus; Artwork/Image galleries retain their distinct format/type terms, while typed Resource references and audio libraries share UID/title corpora per Resource type. Relevance uses the complete catalog, then live Notes, usage and allowed-identity filters restrict ranked results before pagination. A Notes stream update does not rebuild indexes; native project invalidation still rereads and republishes the Project, including after an MCP Note write. Local draft collections, mixed graph counterparts and mixed-type Resource pickers retain their explicit local semantics. This renderer ownership does not share indexes with MCP or Graph worker snapshots.

Renderer native factories receive narrow late-resolved transport getters from the desktop composition root. Project CRUD stays required in `ProjectRepository`. Optional `EditorProjectHost` supplies native health, refresh and external invalidation; `EditorProjectTransfer` supplies source import/export, and `EditorProjectDirectories` supplies native directory and blocked-project actions. Each independently available method is the capability truth. Resource import, native source-path admission and SFX optimization are separate capabilities; optimization types belong to `EditorResourceOptimization`, while the filesystem owner explicitly implements both core repository and optimization contracts. Selected capabilities determine controls and workspace admission, including direct Build/MCP route entry. Omitted integrations do not acquire listeners or silently select native defaults. Forced unsupported actions settle with explicit failures, and unavailable Refresh rejects before Board release or draft discard. Core-only Editor readiness does not depend on native health; an installed health reader remains authoritative. UI consumes admitted domain results, never IPC result envelopes. Scoped subscriptions validate event payloads and release native listeners with their consumer. Renderer bootstrap acquires the MCP request bridge after router creation, registers its release in the renderer host Scope, and supplies the exact shared Board, draft and write-admission owners. The bridge separately owns request/cancel streams; partial registration failure unwinds its producers, and host disposal releases the shared Board publication. Board requests resolve the shared Save / Discard / Cancel decision and check live write admission before navigating to the current project’s Board, then reread canonical source before execution. Refresh requests stay on the current route and invoke canonical Editor Refresh after exact project/navigation admission; they share native correlation, trusted-sender checks, cancellation and producer shutdown. These renderer seams do not alter native IPC authorization, filesystem writes, revision checks, portable data or MCP repository ownership.

The filesystem repository implements product capabilities; it does not own their schemas or renderer presentation. Renderer code sees no managed project path, file handle, native object or mutable repository state. A browser-selected Resource contributes only its native source path so Electron main can stream or copy it without an IPC byte payload.

The filesystem Project Repository and MCP storage capture `FileSystem` and `Path` from their construction host; Electron main, CLI and native test roots provide the platform. Returned operations keep those exact capabilities even under another caller context. The factories do not install `NodeServices` or accept a second filesystem override; native streaming, lockfile mechanics and crypto retain their concrete owners.

Internal `Project` and `ProjectCommit` values carry a prepared `GameConfig` with `itemById`. Native IPC dispatch uses [`serializeProjectFn`](../../../src/project-authoring/fn/serializeProjectFn.ts) to publish the unchanged canonical transport shape; renderer [`ProjectPayloadSchema`](../../../src/project-authoring/schema/ProjectPayloadSchema.ts) validates and prepares that payload again. Project and commit payload admission extends the canonical [`ProjectRecordSchema`](../../../src/project-authoring/schema/ProjectRecordSchema.ts), preserving its timestamp checks alongside transport metadata agreement and commit revision ordering. The accepted config is materialized without another schema parse; catalog preparation still detaches its values. Raw config write requests remain canonical, while repository readers and authoring projections use the map. Resource bytes, revision policy and the portable file set are unchanged.

## Dependency shape

This island has deliberate cross-process and lifecycle coupling:

- `project-authoring/filesystem → project-authoring` implements the repository contract and consumes Project schemas/errors.
- `electron/main/editor-project → project-authoring + electron/contract/editor` owns GUI IPC authorization and dispatch, not filesystem policy.
- `project-authoring → electron/contract/editor` is the renderer transport edge. It cannot import Electron main.
- `authoring-session ↔ project-authoring` is renderer lifecycle composition: session reads and republishes repository results; product operations publish canonical commits into the mounted projection.
- `project-authoring ↔ project-note` and authoring products cross at exact repository or presentation contracts. No root is a generic Editor superdomain.
- `filesystem-write` stays mechanical and imports none of its product consumers. The Editor repository supplies path ownership, file sets, serialization and error meaning.
- MCP calls the same Project Repository capabilities and revision checks. It never owns a second project store or bypass mutation path.
- Source import/export transfers portable project directories through the managed repository. Serapacks are one-way playable Build output and are unavailable to project or resource imports.
- Electron main composes the filesystem MCP storage, HTTP server, tools and optional ngrok tunnel for the open Editor project.
- Renderer MCP Electron factories bind only the pure preload contract. Node MCP backend owners cannot import those factories; transport consumes Editor payload schemas as types only.

The top-level domain graph is cyclic; the process authority is not. Physical mutation terminates in this filesystem repository.

## Repository state

One process-lifetime repository owns:

- A serialized operation semaphore for repository reads, writes and artifact consumption; source compilation does not acquire it.
- The catalog of managed/external roots and discovery metadata.
- One in-memory `ProjectState` per opened project, derived from disk.
- Current Project, Note and Build operations.

Native readers may use [`readProjectSnapshotFx`](../../../src/project-authoring/filesystem/fx/createFilesystemEditorProjectRepositoryFx.ts) from the owned repository contract. It checks the accepted Project under the existing operation semaphore and returns either a detached Project plus an opaque publication token, the same token with `unchanged`, or `null` when absent. Tokens are weakly keyed by immutable internal Project objects; they are not a parallel revision counter. Commits and Refresh replace that object even when disk revision is unchanged; Notes-only writes do not. Tokens never cross renderer IPC or enter files. MCP uses this conditional read to avoid cloning an unchanged project before graph queries; ordinary reads retain their detached-value contract.

The catalog never copies canonical project identity or mutable project fields. `game.json.meta.id` remains project/package identity. Invalid catalog entries stay independently visible with their concrete error until explicitly dismissed by exact root. Dismissal preserves files and persists in the catalog so managed discovery does not restore the row. Explicitly reopening a repaired folder clears dismissal and retains its catalog ownership.

Managed roots may be deleted only by explicit managed-project deletion. External roots are edited in place; deletion only unregisters them. Serakki writes only allowlisted owned paths and preserves `.git` plus unrelated files.

## Current-tree writes

Writers share `editor.lock` and apply their already validated file plan in order on a best-effort basis.

Config, Item and Resource commits use the shared [Project revision policy](../../../src/project-authoring/fn/readNextProjectRevisionFn.ts) to advance `revision` and `updatedAtMs` within their safe-integer contract. An exhausted revision remains readable; a write requiring its successor fails before file changes or canonical publication in both filesystem and memory repositories.

```text
validate the authored result
→ compute exact changed writes and removals
→ write each owned file
→ apply exact removals
→ verify the resulting metadata
→ publish the fresh Project projection
```

Path containment and owned-file validation apply to supported regular project entries; symlinks are unsupported. There is no per-file atomic replacement, aggregate journal, rollback or crash recovery: an interrupted write can leave an incomplete file, which may require manual repair before reopening. Item/config commits reconcile Note links against the final item UIDs; resource deletion removes Note resource UIDs in the same ordered plan. Single-file mechanics belong to `src/filesystem-write`.

## Resource bodies and incremental saves

Every Artwork, Image, Music and SFX resource has an immutable filename UID and a required adjacent `<uid>.json` with `{ title }`. Importing files creates fresh UIDs, including repeated imports of the same content. Replacement preserves UID and type. Portable source import/export preserves this metadata. Serapacks retain the sidecar of each packed resource as required manifest metadata but omit Notes and other project authoring data; their derived bodies are not imported back into source libraries.

Project projections carry resource UID, title, semantic type, byte size and a filesystem version token, never binary bodies or MIME. Open/Refresh reads file metadata. Item/config saves compare authored objects in memory and publish only changed JSON files plus the revision marker; they do not read, compare or serialize unchanged resource bodies. Resource import, replacement and explicit SFX optimization supply only changed bodies or native source paths. Audio import keeps canonical Ogg/Opus unchanged or analyzes and streams one conversion at a time through a PATH-visible FFmpeg, trimming only silent edges without buffering the track in application memory. Title edits write only the adjacent JSON sidecar; identity and binary content stay unchanged. New resource metadata is verified after its ordered file write and before repository publication.

[`../../../src/project-authoring/filesystem/fx/writeProjectChangesFx.ts`](../../../src/project-authoring/filesystem/fx/writeProjectChangesFx.ts) owns those deltas; `writeProjectFilesFx` remains the complete initial create/import writer. Both use the same ordered write owner and Note reconciliation.

[`../../main/createEditorResourceProtocolFx.ts`](../../main/createEditorResourceProtocolFx.ts) serves requested versioned Resource URLs to image and audio consumers, including Editor Board and Music preview. It admits the URL against the registered resource, checks the contained path and streams the native file response without retaining its body in Electron main. Audio byte ranges are forwarded to the native file request. Unrequested resources are not opened; ordinary saves do not touch them. Replacement changes only that resource's URL. Build validates typed references, derives only oversized Artwork into the persistent visual cache, and streams cached derivatives or unchanged source bodies directly into Serapack. Music includes the global playlist and item detail requests.

Renderer resource consumers resolve identities through [`ProjectResourceUrls`](../../../src/project-resource/service/ProjectResourceUrls.ts); the desktop factory selects the native URL format without opening resource bodies. Mounted presentation and each live Editor Board hold separate scoped sessions, so provider unmount cannot revoke a Board resource. The host-neutral [`EditorLayer`](../../../src/authoring-session/layer/EditorLayer.ts) owns Board, unsaved changes and write admission, using injected diagnostics, URLs and registry. Renderer bootstrap supplies those exact owners to the MCP Board bridge after router creation; its host Scope release stops producers before Board release. Filesystem protocol admission, streaming and revision checks are unchanged.

## Renderer replacement flow

Ordinary product save:

```text
capture expected revision
→ validate complete owning entity
→ serialize through ProjectWriteAdmission and repository semaphore
→ commit disk
→ return one ProjectCommit
→ publish it to the still-mounted project Atom
```

Item and Project saves, and Item deletion, finish admitted persistence and canonical publication even after their initiating UI leaves. Terminal save/delete navigation belongs only to the originating mounted entity session; late completion must not redirect a successor route. The exact UI owners are [`useFormController`](../../../src/item-authoring/ui/useFormController.ts), [`useProjectFormController`](../../../src/project-authoring/ui/useProjectFormController.ts), and [`useDeleteController`](../../../src/item-authoring/ui/useDeleteController.ts).

SFX **Optimize** follows this same write path. The renderer passes exact UIDs and one semantic resource type. Main holds the repository semaphore while it processes one resource at a time through temporary files, then copies only changed files through one ordered write plan and publishes one fresh Project projection. SFX is scanned for silent edges and re-encoded only when trimming is needed. Resource bodies are not accumulated in JavaScript memory. Optimization does not invoke Serapack Build or its 512 px Artwork bake; Artwork, general `image/` and Music resources are not optimized.
The filesystem operation reports completed resources over a dedicated renderer event. One project-scoped, process-lifetime Atom owns the command and its latest progress, so route changes neither interrupt optimization nor erase its pending or settled presentation.

Resource import checks the same renderer write admission and finishes an admitted native commit through Project publication even if its caller unmounts. Native source transfers serialize import preparation, conversion, commit and cleanup with source export. Idle waits acquire the transfer permit before awaiting repository operations, so Refresh also drains imports that have not reached their repository write yet.

CLI imports while the desktop application runs use the existing loopback server's authenticated `/api/editor/cli-import` endpoint. [`startLocalStartServerFx`](../startLocalStartServerFx.ts) owns API admission and the shared Editor runtime metadata (`~/.serakki/editor/runtime.json`); [`requestEditorCliImportFx`](../../../src/resource-authoring/fx/requestEditorCliImportFx.ts) owns optional CLI dispatch. Electron composition supplies the same repository and source-transfer semaphore used by renderer import/export and publishes the ordinary Project-changed event after a successful commit. Dirty drafts retain their original token under the existing publication policy. The endpoint is independent of MCP settings. Only one application instance may own the shared Editor data; concurrent instances are unsupported. Missing discovery or a dead advertised process allows standalone CLI import; errors after dispatch do not allow a second writer or automatic retry.

Hard Refresh and project replacement use a stronger boundary:

```text
acquire replacement admission
→ await repository idle
→ release current Editor Board Game
→ replace/reread canonical disk state
→ discard renderer drafts
→ publish one fresh Project
→ recreate Editor Board Game
```

Project Write Admission serializes accepted renderer writes. Save, delete, import and optimization commands hold admission through preparation, native commit and canonical publication; nested repository writes reuse the same fiber-owned admission. Refresh closes admission to new writes and drains accepted commands before rereading disk or discarding drafts. Waiting commands remain interruptible before execution, and revision checks still reject stale content.

Project Write Admission rejects replacement during an already pending route transition, reading current router state before taking the lock. Once acquired, it excludes ordinary writes and route changes until this replacement handshake finishes, including hard Refresh. Navigation reads the live admission before and after any asynchronous draft decision, so replacement cannot discard drafts or resynchronize a Board belonging to a successor route.

An identity rename first resolves the current draft leave decision, then holds the same admission authority from its revision-pinned write through navigation to the new project ID. This excludes replacement and unrelated navigation; ordinary writes keep repository revision checks. Only the rename's terminal route bypasses the navigation guard while its lease is live. Failure releases admission and remains visible in the rename dialog.

Project and Item save command state belongs to the mounted form, so explicit Refresh clears rejected-save errors together with the draft. Revision conflicts carry a typed `revision-conflict` transport reason. The shared draft session reads fresh source and asks Cancel / Save before retrying with that exact revision; another race requires another confirmation. The dialog holds no write admission lock while awaiting a decision. Project form retries apply only the local authored field and identity delta to fresh config. A failed disk refresh keeps the draft; Refresh failures are exposed in that banner.

Application diagnostics record successful IPC revision transitions (operation, project, expected/previous/result revision), MCP invalidation reads, and renderer Refresh start/completion/failure with its last stage. These records contain identities and revision tokens, never authored config or resource bodies.

GUI Editor MCP wire diagnostics are persisted separately in `~/.serakki/diagnostics/editor-mcp.md` (rotated at 5 MiB, four archives). Calls carry a local correlation ID, request ID, project, tool name, elapsed time, HTTP status and MCP outcome, including SDK validation failures and unknown tool names. Graph calls include bounded whitelisted arguments, snapshot/status/truncation and per-query batch errors. `artwork_import` records the download URL's protocol, hostname, port and credential presence. When its public-host filter rejects every resolved address, a separate local record names that host and the DNS addresses considered. The temporary URL's path and query, headers, credentials, other tools' arguments, authored JSON documents and successful graph rows are omitted. Capture is capped at 256 KiB and detail at 16 KiB; oversized requests bypass observation and oversized responses are explicitly marked. This local debugging log is excluded from exported support bundles; general support-log redaction stays unchanged.

The Editor does not watch project files. External edits require stopping other writers, finishing filesystem changes and explicitly refreshing before further authoring. Close/reopen may reuse process-owned repository state. UI Refresh and MCP `refresh_project` use the same renderer replacement lifecycle: reread disk, discard drafts and save errors, and reset Board even at the same revision. Refresh does not synchronize concurrent writers or merge conflicts. Supported CLI imports use the live repository instead of external writes. Build reads the saved source tree independently, and requested image and audio bodies come directly from their registered disk paths. There is no filesystem watcher, repair mode, partial load or second renderer store.

## Output version and Build admission

Output version settings live as structured `game.json.version` fields. Ordinary authoring preserves them. Editor Build saves a validated choice onto the current game file without changing authoring revision, then compiles the saved tree without comparing it with mounted Editor state. Saving and updating the renderer metadata settle together even when compilation fails; this metadata update never publishes or resets the live Board. Build uses the saved output version as-is.

Build and CLI pack first clear the output build directory, then compile JSON and stream resources directly from the saved source tree into the final Serapack archive. CLI and Editor imports convert image inputs and check only square Artwork dimensions; AVIF filenames preserve their source bytes without decoder validation. Audio retains its own admission. Build trusts these sources. Only oversized Artwork is resized to 512 × 512 with lossless 4:4:4 AVIF, effort 1, and retained in the persistent visual cache. Smaller Artwork, Images and audio stream unchanged from their source paths. The visual cache holds only derived Artwork. There is no staged source/resource snapshot or pending output archive: packing writes directly to the final artifact path. Failure does not preserve an earlier artifact and can leave an incomplete output archive. The caller must keep the project inputs unchanged and run only one Build for that project until packing finishes; concurrent writes or overlapping builds are unsupported. Source compilation acquires neither the repository operation semaphore nor a project/build lock. Output version writes and artifact consumption retain their existing serialization and project locks. The build descriptor carries its actual formatted version, revision and content hash. Installation derives compatibility from that artifact, not from mutable output settings. There are no history, object-store or scenario operations.

Project creation and source import preserve existing `.gitignore` content while adding disposable build/cache and project-lock rules. Opening an existing project and compiling it do not repair or edit its `.gitignore`.

Explicit Build always compiles the saved tree and retires the previous reusable result before starting; a failed rebuild leaves no reusable descriptor. A requested cache reuse admits a successful build only for the exact accepted native Project object in this repository process; ordinary detached reads and Notes preserve that identity, while authored changes, output version changes and hard Refresh replace it, including Refresh with the same revision. Installation re-admits that current Project identity under the repository semaphore and project lock before verifying and consuming the exact artifact bytes. Export verifies the requested artifact hash and revision without requiring current Project identity. The renderer retains the replacement epoch alongside each Build result, so revision equality alone cannot revive a stale result across Refresh or route remount.

## IPC and MCP

- Main validates the registered Serakki renderer, exact main frame, trusted URL and request schema before dispatch.
- Renderer validates every result again through the pure transport contract.
- Repository failure is serialized as the exact project operation plus bounded message, not leaked native state.
- Editor persistence may fail independently without preventing gameplay boot; Editor channels report unavailable state.
- The MCP handler captures the registered authoring JSON Schema catalog once when its server factory is created. Requests read and optionally expand that catalog without regeneration; project edits do not change these static contracts.
- MCP uses the same schema, expected revision, reference checks and repository mutation operations. Note edits, relationship removal and deletes use the exact `updatedAtMs` returned by the last read as their freshness token. Notes MCP collection composes Item UID, Resource UID and content filters before pagination; collection/detail resolve current Item and Resource presentation.
- Item line authoring reads one canonical line through `item_line_json` and replaces that complete line through `replace_item_line`; the owning item, sibling order and sibling lines remain untouched. Project validation can suppress warning details while retaining their count.
- Successful MCP mutation emits invalidation; the renderer rereads canonical repository state. Notes also refresh after a local project revision changes. Their draft lifecycle follows [Editor sidecars](../../../CONFIG.md#editor-sidecars): [`useNotesController`](../../../src/project-note/ui/useNotesController.ts) keeps a dirty edit visible with its local text, links and original `expectedUpdatedAtMs` when its Note disappears from the active global, Item, Artwork or Image collection, including scoped unlinking. The retained row is presentation-only; it does not recreate the canonical Note. A missing-source Save retains the draft. A stale Note Save offers explicit confirmation against its fresh `updatedAtMs`; Cancel retains local values, and Save keeps the repository freshness check. Only loaded, pristine edits with no pending operation may close implicitly after removal; dirty edits close after a successful Save or explicit discard.

## Changing this island?

Likely affected:

- Project Repository contract, Electron transport schemas and IPC tests.
- Catalog/open/refresh/delete lifecycle and managed-versus-external ownership.
- Ordered current-tree writes and native filesystem portability tests.
- Authoring Session replacement, unsaved changes and Editor Board teardown/recreation.
- MCP mutation and invalidation when a repository command changes.
- Notes or Build when their repository operation or portable file set changes.
- Build/CLI admission when saved source or output metadata changes.

Usually not affected:

- Installed-game Runtime saves and recovery; they use separate Game Persistence ownership.
- Gameplay Runtime, Tick and production behavior.
- Graph relationship queries and Pixi presentation.
- Serapack catalog selection unless Build/install or portable source semantics change.

The standalone [`Editor entry`](../../../src/editor-entry/ui/mountEditorFx.tsx) reuses the same project and tool routes with a host-owned container and leave destination. It does not import desktop admission, Launcher or installed-Game routes. Its caller Scope retires route work before releasing the selected Board; the filesystem repository, native catalog and close handshake remain desktop composition. The alternative [`memory repository`](../../../src/project-authoring/memory/fx/createMemoryProjectRepositoryFx.ts) implements the core contract without native I/O. It reuses the shared template, line identity, resource deletion and Note reference policies; native file writes, locking, Build, IPC authorization and MCP ownership retain these filesystem owners. The [`memory Editor Layer`](../../../src/editor-entry/fx/createMemoryEditorLayerFx.ts) composes that repository with the existing Editor lifecycle and a leased resource URL host.
