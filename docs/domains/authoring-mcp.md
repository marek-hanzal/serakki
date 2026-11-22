# Studio MCP

Maintainer map of the project-scoped MCP server on the Studio application listener. Clients never read this file: everything a client must know lives in tool descriptions, input schemas and the bundled handbook (see [Client-facing text](#client-facing-text)). The [authoring.md](../game/authoring.md) owns authoring semantics; [studio-command.md](studio-command.md) owns Board command execution; [studio-project.md](studio-project.md) owns the repository.

## Entry owners

All owners live in `@studio/src/authoring-mcp`. Start from [`createMcpHttpHandlerFx`](../../@studio/src/authoring-mcp/fx/createMcpHttpHandlerFx.ts) (the `/api/mcp` Fetch route on the existing listener), [`createServerFx`](../../@studio/src/authoring-mcp/fx/createServerFx.ts) (listener-owned callback runner, schema catalog and knowledge corpus; the per-request server with its instructions, `project` and `refresh_project`, wiring the tool families), the `register*ToolsFx` tool families, [`createStudioMcpOwnershipFx`](../../@studio/src/authoring-mcp/fx/createStudioMcpOwnershipFx.ts) (startup with Studio storage, project context, and the callback Scope that close settles) and [`StudioToolAnnotations`](../../@studio/src/authoring-mcp/constant/StudioToolAnnotations.ts) (the only behavior annotation vocabulary).

## Cross-owner invariants

### Repository and tokens

- MCP owns no project state. Every read and write goes through the backend [`ProjectRepository`](../../@studio/src/project-authoring/service/ProjectRepository.ts) shared with UI and live CLI.
- The authoring token is the repository's [`ProjectSnapshotRead.authoringToken`](../../@studio/src/project-authoring/type/ProjectSnapshotRead.ts); its replacement rules belong to [studio-project](studio-project.md#repository-and-publication).
- Token checks for writes happen inside the repository write permit, never in tool code; a tool only forwards the client's token.
- Reads take no token and always read the current publication. Authoring reads (`project`, `project_json`, the collections, Item/Space/Atmosphere detail and JSON reads, `item_section_read`, `item_delete_impact`, `material_read`, `export_translations`) return its token in `structuredContent.token` for a later write; image reads, `validate_project` and Board steps return none. Follow-up calls a read builds (pages, details, previews) carry no token.
- Input rejection (protocol, JSON or schema) precedes repository admission, so it never mutates and never changes the token.

### Cancellation

- A tool is cancellable only when it passes `context.mcpReq.signal` into the callback runner owned by [`createServerFx`](../../@studio/src/authoring-mcp/fx/createServerFx.ts); search `@studio/src/authoring-mcp` for that argument to list them. Writes never pass it.
- Cancellation interrupts waiting admission and asks dispatched native work to cancel. It never undoes committed Board steps or an admitted Refresh; their own lifecycle settles before interruption is confirmed.
- Every other tool, especially every write, runs to settlement on the listener runtime after a client disconnect.

### Listener-owned lifetimes

- The listener owns the callback runtime and knowledge corpus. A new `McpServer` per request owns nothing durable.
- Closing the listener rejects new tool requests; accepted work keeps its existing settlement owner.
- MCP starts with Studio storage; when storage or initialization failed, `/api/mcp` answers HTTP 503 with its code.
- The listener has no authentication. Images (Artwork previews and atlases, Board screenshots) exist only as inline `image` content of their tool result; the listener serves no image URLs.

### Writes and notification

- Multi-Item and section writes build one complete candidate through [`patchItemsFx`](../../@studio/src/item-authoring/fx/patchItemsFx.ts) and commit once; one accepted commit yields one notification.
- A failed renderer notification never changes the write acknowledgement.
- `board_command` and `refresh_project` reuse the renderer draft Save / Discard / Cancel admission through [studio-command](studio-command.md); MCP never navigates to another project.

## Flow

```text
HTTP listener → createMcpHttpHandlerFx.fetchFn (/api/mcp, 503 while not started)
  → createMcpDiagnosticHandlerFx (wire record; skips a declared body above its capture cap)
  → SDK entry (body bound: declared length refused before any read, 413)
    → createServerFx.create(request)   // per-request McpServer, listener runtime
      → tool callback → admission (McpInputLimits, parseToolInputJsonFx, Zod)
      → ProjectRepository read/write under its permit (token check)
      → Board/Refresh: StudioMcpProjectExecution → studio-command bridge → renderer
      → notifyProjectChangedFx → renderer invalidation
```

## Client-facing text

- Server instructions (in [`createServerFx`](../../@studio/src/authoring-mcp/fx/createServerFx.ts)) are a short bootstrap; clients may prepend them to every tool description.
- Tool descriptions and schema `.describe()` texts own purpose, admission, failure codes, defaults and schema IDs.
- Workflows and shared rules live in [`docs/mcp/*`](../mcp/overview.md), bundled through [`KnowledgeCatalog`](../../@studio/src/authoring-mcp/constant/KnowledgeCatalog.ts); every advertised topic must fit the knowledge read budget, enforced by its product scenario.
- Output schemas stay out of `tools/list`; receipt and result schemas are discoverable by registry ID through `schema`.
- A behavior change that a client must notice updates one of these surfaces, never this map.

## Impact

Likely affected: MCP tool admission and presentation, write-token recovery, Local MCP startup, Board/Refresh bridging, handbook bundling.

Explicit non-impact: repository persistence and autosave, engine rules and Tick, Game runtime, CLI standalone commands (they do not start MCP).
