# Studio MCP

Maintainer map of the project-scoped MCP server on the Studio application listener. Clients never read this file: everything a client must know lives in tool descriptions, input schemas and the bundled handbook (see [Client-facing text](#client-facing-text)). The [authoring.md](../game/authoring.md) owns authoring semantics; [graph.md](graph.md) owns relationship-query semantics; [studio-command.md](studio-command.md) owns Board command execution; [studio-project.md](studio-project.md) owns the repository.

## Entry owners

All owners live in `@studio/src/authoring-mcp`. Start from [`createMcpHttpHandlerFx`](../../@studio/src/authoring-mcp/fx/createMcpHttpHandlerFx.ts) (routes and body admission on the existing listener), [`createArtworkImageRouteFx`](../../@studio/src/authoring-mcp/fx/createArtworkImageRouteFx.ts) (Artwork preview and atlas URLs with optional publication pins), [`createServerFx`](../../@studio/src/authoring-mcp/fx/createServerFx.ts) (listener-owned callback runner, schema catalog, graph admission, evidence stores and knowledge corpus; the per-request server with its instructions, `project` and `refresh_project`, wiring the tool families), the `register*ToolsFx` tool families, [`createStudioMcpOwnershipFx`](../../@studio/src/authoring-mcp/fx/createStudioMcpOwnershipFx.ts) (startup with Studio storage, project context and epoch) and [`StudioToolAnnotations`](../../@studio/src/authoring-mcp/constant/StudioToolAnnotations.ts) (the only behavior annotation vocabulary).

## Cross-owner invariants

### Repository and tokens

- MCP owns no project state. Every read and write goes through the backend [`ProjectRepository`](../../@studio/src/project-authoring/service/ProjectRepository.ts) shared with UI and live CLI.
- The authoring token is the repository's [`ProjectSnapshotRead.authoringToken`](../../@studio/src/project-authoring/type/ProjectSnapshotRead.ts); its replacement rules belong to [studio-project](studio-project.md#repository-and-publication).
- Token checks for writes happen inside the repository write permit, never in tool code; a tool only forwards the client's token.
- Every read that builds a follow-up call pins it to the token of the publication it read; stale pinned calls return a restart call instead of reading newer content.
- Input rejection (protocol, JSON or schema) precedes repository admission, so it never mutates and never changes the token.

### Graph freshness

- [`createServerFx`](../../@studio/src/authoring-mcp/fx/createServerFx.ts) retains only the last graph publication per listener and asks the repository with its opaque native token under a one-permit admission semaphore. An unchanged reply reuses the snapshot; a changed reply is published through [`createProjectGraphFx`](../../@studio/src/graph/fx/createProjectGraphFx.ts).
- The semaphore covers admission only; traversal runs on the captured snapshot reader. Graph pins (`revision`, `snapshotId`) are independent of authoring tokens.

### Cancellation

- A tool is cancellable only when it passes `context.mcpReq.signal` into the callback runner owned by [`createServerFx`](../../@studio/src/authoring-mcp/fx/createServerFx.ts); search `@studio/src/authoring-mcp` for that argument to list them. Writes never pass it.
- Cancellation interrupts waiting admission and asks dispatched native work to cancel. It never undoes committed Board steps or an admitted Refresh; their own lifecycle settles before interruption is confirmed.
- Every other tool, especially every write, runs to settlement on the listener runtime after a client disconnect.

### Listener-owned lifetimes

- The listener owns the callback runtime, the graph publication, evidence stores and knowledge corpus. A new `McpServer` per request owns nothing durable.
- Project context carries an epoch. Leaving the project bumps it; evidence published under an older epoch is refused.
- Closing the listener rejects new tool and media requests; accepted work keeps its existing settlement owner.
- MCP starts with Studio storage; `/api/mcp/status` stays served even when it failed to initialize. Pinned Artwork preview URLs check their publication before and after rendering.
- The listener has no authentication; download URL origins honour the last `X-Forwarded-Host`/`X-Forwarded-Proto` per request.

### Evidence publication

- [`createMcpEvidenceFx`](../../@studio/src/authoring-mcp/fx/createMcpEvidenceFx.ts) is the single evidence store for `validation-report`, `board-evidence`, `recipe-edit` and `build-evidence`.
- Evidence is captured once and immutable; later edits never change it. URIs bind listener, epoch and captured content.
- Unavailable capture (size, project switch) is reported beside the normal result; it never fails the committed operation it describes.
- Build evidence is published only for explicit desktop Builds that succeed while MCP is ready and the same project stays open.

### Writes and notification

- Multi-Item and section writes build one complete candidate through [`patchItemsFx`](../../@studio/src/item-authoring/fx/patchItemsFx.ts) and commit once; one accepted commit yields one notification.
- A failed renderer notification never changes the write acknowledgement.
- `board_command` and `refresh_project` reuse the renderer draft Save / Discard / Cancel admission through [studio-command](studio-command.md); MCP never navigates to another project.

## Flow

```text
HTTP listener → createMcpHttpHandlerFx (status/media routes, bounded body, 413)
  → createMcpDiagnosticHandlerFx (wire record)
  → SDK entry → createServerFx.create(request)   // per-request McpServer, listener runtime
      → tool callback → admission (McpInputLimits, parseToolInputJsonFx, Zod)
      → ProjectRepository read/write under its permit (token check)
      → graph: readGraphFx → createProjectGraphFx snapshot
      → Board/Refresh: StudioMcpProjectExecution → studio-command bridge → renderer
      → evidence: createMcpEvidenceFx (listener store)
      → notifyProjectChangedFx → renderer invalidation
```

## Client-facing text

- Server instructions (in [`createServerFx`](../../@studio/src/authoring-mcp/fx/createServerFx.ts)) are a short bootstrap; clients may prepend them to every tool description.
- Tool descriptions and schema `.describe()` texts own purpose, admission, failure codes, defaults and schema IDs.
- `graph_schema_json` semantics ([`readGraphSchemaTextFn`](../../@studio/src/authoring-mcp/fn/readGraphSchemaTextFn.ts)) own graph query guidance.
- Workflows and shared rules live in [`docs/mcp/*`](../mcp/overview.md), bundled through [`KnowledgeCatalog`](../../@studio/src/authoring-mcp/constant/KnowledgeCatalog.ts); every advertised topic must fit the knowledge read budget, enforced by its product scenario.
- Output schemas stay out of `tools/list`; receipt and result schemas are discoverable by registry ID through `schema` and MCP resources.
- A behavior change that a client must notice updates one of these surfaces, never this map.

## Impact

Likely affected: MCP tool admission and presentation, token/stale recovery, evidence resources, Local MCP startup, Board/Refresh bridging, handbook bundling.

Explicit non-impact: repository persistence and autosave, graph query semantics, engine rules and Tick, Game runtime, CLI standalone commands (they do not start MCP).
