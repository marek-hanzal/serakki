# Studio persistence map

Desktop runs one backend-process in-memory Project Repository shared by UI, MCP and live CLI; the public Studio demo runs the same [memory repository](../../@studio/src/project-authoring/fx/createMemoryProjectRepositoryFx.ts) inside its own document through the [Web memory Studio host](../../@web/src/studio-demo/fx/createMemoryStudioLayerFx.ts) without a persistence target. This map owns the [portable project layout](#portable-project); the [authoring.md](../game/authoring.md) owns authored semantics and [version.md](../engineering/version.md) compatibility.

## Non-obvious owners

Repository operations live in [`ProjectRepository`](../../@studio/src/project-authoring/service/ProjectRepository.ts) and `project-authoring`; drafts in `authoring-session`. These sit elsewhere or cross modules:

| Concern | Owner |
| --- | --- |
| Shared memory core (desktop and Web demo) | [createMemoryProjectRepositoryFx](../../@studio/src/project-authoring/fx/createMemoryProjectRepositoryFx.ts), [Web memory Studio host](../../@web/src/studio-demo/fx/createMemoryStudioLayerFx.ts) |
| Coalesced single-target autosave | [createProjectAutosaveFx](../../@studio/src/project-authoring/fx/createProjectAutosaveFx.ts) over Game's [persistSnapshotFx](../../@game/src/snapshot-persistence/fx/persistSnapshotFx.ts) |
| Whole-Config field ordering at serialization | [normalizeGameConfigFn](../../@game/src/game-config/fn/normalizeGameConfigFn.ts) |
| Versioned media delivery | [handleStudioMediaFn](../../@studio/src/resource-delivery/handler/handleStudioMediaFn.ts) and [serveStudioResourceFx](../../@studio/src/resource-delivery/fx/serveStudioResourceFx.ts), which pins the admitted file through Game's [serveResourceFx](../../@game/src/resource-delivery/fx/serveResourceFx.ts) |
| Native import and directory dialogs | [registerStudioProjectIpcFx](../../@studio/main/studio-project/ipc/registerStudioProjectIpcFx.ts) |
| Build admission and output rules | [BuildCommandAtoms](../../@studio/src/studio-build/atom/BuildCommandAtoms.ts), [createBuildOperationsFx](../../@studio/src/project-authoring/fx/createBuildOperationsFx.ts) |
| Export and Save as | [exportStudioProjectFx](../../@studio/src/project-authoring/fx/exportStudioProjectFx.ts), [saveStudioBuildFx](../../@studio/src/studio-build/fx/saveStudioBuildFx.ts), shared [saveDirectoryFx](../../@studio/src/browser/fx/saveDirectoryFx.ts) |
| Route execution retirement before Board release | [createDocumentRouteSessionFx](../../@studio/src/routing/fx/createDocumentRouteSessionFx.ts) |

## Transport and ownership

- Accepted memory snapshots are canonical. Renderer Atoms, drafts, URLs, Build descriptors and Board state are projections.
- TSS owns one listener. Start server functions, MCP and live CLI call the same captured repository; requests create no second store or write semaphore.
- Source is admitted once on opening and replaced only through explicit Refresh; ordinary reads and edits use accepted memory. Mutations return serialized canonical payloads; clients validate and prepare them before publishing into the projection. Domain UI never sees transport envelopes or native paths.
- Item/config commits carry complete prepared resource metadata with their config and revision, never media bodies.
- Only the desktop local event port holds an SSE connection, for project invalidations and Board requests/cancellation. Ordinary data admission never depends on it; recovery rereads state and never replays mutations.
- Native import captures its renderer binding at IPC entry; dialogs run outside backend admission and the selected operation rechecks that binding under the shared backend permit.
- Engine, Tick, Board state and drafts remain client-owned. MCP Board/Refresh reuses the renderer Save / Discard / Cancel decision ([studio-command](studio-command.md)).

## Repository and publication

- UID rules belong to [authoring.md](../game/authoring.md#identity-and-references). Create-only Item writes refuse an existing UID under the write permit; UID generation publishes nothing.
- Authoring tokens are opaque and tied to accepted Project objects. Commits and Refresh replace those objects even at the same revision; authoring tokens never enter project files.
- The canonical source root is captured with each snapshot under the same permit and stays outside portable payloads.
- The memory core detaches every outward read and commit ([cloneProjectFn](../../@studio/src/project-authoring/fn/cloneProjectFn.ts), [projectCommitFn](../../@studio/src/project-authoring/fn/projectCommitFn.ts)); structural sharing never borrows a mutable form or transport input.
- Resource deletion removes supported audio assignments in the common core within the same commit.
- Resource deletion has one batch owner: `deleteResourcesFx` checks the complete set and usages once and publishes one snapshot. Transport and MCP never loop independent writes.
- Native targets share `studio.lock`. Invalid or unavailable external roots stay registered and visible until dismissed. Dismissal and external-project deletion preserve files; only managed-project deletion removes its tree.

## Autosave

- Each accepted mutation enqueues a complete portable snapshot, including resource metadata; the desktop target is the native filesystem.
- Before each attempt the admitted project file must be accessible; an unavailable folder keeps the pending snapshot and error without recreating the source.
- Ordinary saves publish accepted memory immediately; persistence status confirms the later target write.
- Build, Install, Refresh and project exit drain pending persistence for that project; host retirement drains all projects.

## Refresh and drafts

- Refresh drains admitted writes and source transfers, releases Board, rereads disk (source and resources), discards drafts and save errors, publishes the Project, then recreates Board, even at an unchanged revision. It never watches files, merges or undoes interrupted writes; a failed Refresh preserves drafts.
- Navigation and replacement check admission before and after draft decisions.
- A Project ID change is an ordinary Project form save of `meta.id`: the repository rekeys the project, publication uses the new ID and the form returns to its new route. [`StudioProjectRenameAtom`](../../@studio/src/authoring-session/atom/StudioProjectRenameAtom.ts) redirects destinations that still name the old ID.
- Authoring drafts share [useStudioDraftSession](../../@studio/src/authoring-session/ui/useStudioDraftSession.ts).
- Project drafts apply only changed fields to fresh config; other drafts replace their edited entry. Draft retention and conflict rules live on `useStudioDraftSession`.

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

- [`ProjectSchema`](../../@studio/src/game-config-source/schema/ProjectSchema.ts) owns `project.json` as the complete strict snapshot: writer stamp, revision, output `version`, `config` and resource inventory.
- There are no separate game, Item or resource-metadata JSON files; generated `schema.json` is tooling, not a project file. Only the current format is read.
- Project identity derives from `config.meta.id`. Projects support ordinary files and directories only; symlinks anywhere, including a linked root, are unsupported.
- Game never opens this private format; Build creates the separate compiled pack ([authoring.md](../game/authoring.md#compile-and-build)).

### One writer and external edits

- A desktop project has one writer: Studio, MCP and supported CLI imports through the same repository.
- For external file edits: stop Studio/MCP/CLI writes, finish the changes, then explicitly Refresh. Closing and reopening alone may reuse process-owned state. External edits must preserve `meta.id`.
- Live CLI Artwork/Image import and Artwork replacement use the running Studio's endpoint and the shared repository permit, publishing without hard Refresh. Without a live process the CLI imports standalone; a dispatched failure never falls back to a second writer.

### Output version

- `project.json.version` is `{ major, minor, suffix? }`, the last manually chosen output version; [`VersionPartsSchema`](../../@studio/src/game-version/schema/VersionPartsSchema.ts) owns its shape. Fresh projects start at 1.0.
- Authors decide compatibility; there is no content diff or automatic bump.

## Media and Build

- Resources keep filename UIDs and semantic types; titles live in the snapshot inventory. Import creates fresh UIDs; replacement preserves identity and type.
- Visuals require both `<uid>.avif` and `<uid>.pack.avif`; runtime pack metadata never enters portable JSON. Source admission checks both paths without decoding bodies, and ordinary JSON saves or title-only edits never read unchanged media.
- Optimize ([createCommitOperationsFx](../../@studio/src/project-authoring/fx/createCommitOperationsFx.ts)) publishes only changed pack bytes; an unchanged pack keeps its version and the project revision ([CLI](cli.md)).
- Import and replacement accept identical original and pack bytes first, then optimize without undoing the source on failure. The repository guards source version at commit, so late optimization cannot replace a newer source's pack.
- Material Save prepares generated bodies and `Material.baked` before core publication; failed preparation leaves the previous accepted state active ([generated bake resources](../game/authoring.md#generated-bake-resources)).
- Native preparation and Optimize stage bodies under the repository-owned staging root so the accepted revision is served before autosave; retirement drains persistence before cleaning staging.
- Media delivery rejects stale versions before file access and streams the verified body from the opened descriptor; replacement changes only that resource's URL. Authors own visual inspection; there is no durable source/pack proof or cross-body crash recovery.
- Image and audio preparation belong to [Studio media workers](image-processing.md). The native backend only admits prepared Ogg/Opus headers; CLI import accepts Artwork/Image only.

### Build, Export and Save as

Their single-flow rules live in the owners listed above. Across them: Build drains pending persistence and writes no authoring data or Board state; Export and Save as share one picker, progress/cancellation lifecycle and directory writer.

## Studio Board session

- The Studio Board runs a temporary Game; it never writes the project or player preferences, and Git versions the project.
- Space selection, time control and language preview act only on the temporary Runtime; Session Reset restores the saved startup configuration.

## Impact

Likely affected: repository contracts, HTTP admission, invalidation/cancellation, catalog lifecycle, writes, authoring replacement, MCP mutations, Build, and source transfers.

Explicit non-impact: engine rules, Tick, Three.js, installed-game save format, and independent Game resource/session lifecycle.
