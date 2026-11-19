# Live Studio commands

This domain owns execution against the currently open project and its ephemeral
Board. MCP and the standalone CLI are consumers. Neither a Local MCP listener nor
an external browser controller is required for CLI playback. There is no playback
UI, timeline editor, second game instance or implicit Board reset.

- [BoardCommandSchema](schema/BoardCommandSchema.ts) owns the shared command batch.
  [BoardCommandInputSchema](../authoring-mcp/schema/BoardCommandInputSchema.ts)
  adds only MCP response/evidence presentation.
- [createStudioCommandBridgeFx](fx/createStudioCommandBridgeFx.ts) binds host
  requests to the exact connected project owner. The existing backend event
  connection carries commands/cancellation and HTTP carries correlated results.
- [createClientStudioCommandBridgeFx](fx/createClientStudioCommandBridgeFx.ts)
  owns draft/navigation admission, canonical reread and request cancellation.
- [runBoardCommandBatchFx](fx/runBoardCommandBatchFx.ts) serializes actions and
  their typed receipts. Studio Board retains its game/resource lifecycle.
- [createBoardDirectionFx](fx/createBoardDirectionFx.ts) directs only the acquired
  canvas through Game's existing camera, Locate and primary pointer seams.

## JSONL playback

Open a project in Studio, then run `serakki-cli studio play --file scene.jsonl`.
`--data` selects an existing Studio instance's data root. Every nonblank line is
one ordinary `{id,type,data?}` Board command. CLI admits the complete batch before
dispatch. Project identity comes from the live owner, never a CLI project flag.

Optional `atMs` makes the batch a timeline: every row then carries a nondecreasing
time from zero, within the existing 60-second scene duration. Camera and pointer
keyframes start at zero and have distinct times within each track. Camera data
uses the existing absolute `pose` contract; pointer `x,y` are continuous Board
cell coordinates, with optional authored `itemUid`. Buttons carry `{down}` and
alternate press/release, ending released. A pointer track requires a camera pose.

The renderer interpolates camera and pointer tracks locally. Other commands run
in authored order at their scheduled boundaries. `mode`, `reset` and
`show_space` remain explicit commands. `reset` optionally accepts
`data: {spaceUid}` to prepare a fresh Board from that authored Space without
changing Project Start. `show_space` only selects an initialized exact runtime
Space ID.
Gameplay clocks and randomness retain their ordinary owners; this is directing,
not deterministic engine replay. Item tracking pins the located runtime identity.

The host focuses the existing window for presentation commands. An editor,
hidden/unfocused window, retired canvas/game or changed displayed Space stops
directing. The request scope cancels a held gesture before releasing camera
ownership; it never converts cancellation into a pointer-up/drop. Successful
earlier actions remain applied if a later action fails. Existing bridge timeout,
disconnect and settlement semantics still apply.

Authored Press timelines live in `project/serakki-press/production/scenes/` and
use this same contract. They explicitly request their reset Space and modes.

Likely impact: live Board commands, renderer command transport, CLI directing and
MCP command receipts. Explicit non-impact: engine rules, saved projects/media,
Game UI, Studio editing UI and application launch arguments.
