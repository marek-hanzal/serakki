# Live Studio commands

This domain owns execution against the currently open project and its ephemeral Board. MCP and the standalone CLI are consumers; CLI playback needs neither Local MCP nor an external browser controller. There is no playback UI, timeline editor, second game instance or implicit Board reset.

| Owner | Contract |
| --- | --- |
| [BoardCommandSchema](../../@studio/src/studio-command/schema/BoardCommandSchema.ts) | The shared command batch; [BoardCommandInputSchema](../../@studio/src/authoring-mcp/schema/BoardCommandInputSchema.ts) adds only its MCP catalog `$id` and title |
| [createStudioCommandBridgeFx](../../@studio/src/studio-command/fx/createStudioCommandBridgeFx.ts) | Binds host requests to the exact connected project owner; the backend event connection carries commands/cancellation and HTTP carries correlated results |
| [createClientStudioCommandBridgeFx](../../@studio/src/studio-command/fx/createClientStudioCommandBridgeFx.ts) | Draft/navigation admission, canonical reread and request cancellation |
| [runBoardCommandBatchFx](../../@studio/src/studio-command/fx/runBoardCommandBatchFx.ts) | Serializes actions and their typed receipts; Studio Board keeps its game/resource lifecycle |
| [createBoardDirectionFx](../../@studio/src/studio-command/fx/createBoardDirectionFx.ts) | Directs only the acquired canvas through Game's camera, Locate and primary pointer seams |
| [readBoardCommandReceiptFn](../../@studio/src/studio-command/fn/readBoardCommandReceiptFn.ts) | Compact receipt shared by MCP `board_command` and `serakki-cli studio play` |

## Invariants

- Admission reuses the renderer draft Save / Discard / Cancel decision and never navigates to another project.
- The complete batch is admitted before dispatch; project identity comes from the live owner, never a CLI flag.
- Successful earlier actions stay applied when a later action fails; there is no rollback.
- Gameplay clocks and randomness keep their ordinary owners; this is directing, not deterministic replay.
- An editor, hidden/unfocused window, retired canvas/game or changed displayed Space stops directing.
- Closing the request scope cancels a held gesture; cancellation never becomes a pointer-up/drop.
- Bridge timeout, disconnect and settlement semantics apply unchanged to every consumer.

## JSONL playback

`serakki-cli studio play` sends one ordinary Board command per nonblank line to the open Studio project. It rejects `screenshot` rows before dispatch, since it prints only the JSON receipt; screenshots go through MCP `board_command`. Timeline, keyframe and button rules are the `.describe()` texts and refinements of `BoardCommandSchema`. Press timelines in `project/serakki-press/production/scenes/` use this contract and request their reset Space and modes explicitly.

## Impact

Likely affected: live Board commands, renderer command transport, CLI directing and MCP command receipts.

Explicit non-impact: engine rules, saved projects/media, Game UI, Studio editing UI and application launch arguments.
