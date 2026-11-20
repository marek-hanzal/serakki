# Serakki knowledge: start here

`knowledge()` returns this overview. Topics are listed in the index below; `gameplay` lists engine subtopics. Knowledge and `schema` reads need no open project.

## Start from the task

- Create an Item (artwork → Material → Item → Space → Board): read `authoring-items` → Create a new Item end to end.
- Add or lay out a Space: read `authoring-spaces`.
- Edit an Item field: search `change item description`.
- Edit one Condition, Counter, recipe or Interval: read `authoring-logic`.
- Find Items, recipes or relationships across the project: read `graph`.
- Build readiness: search `project build blockers warnings`.
- Verify a recipe on the live Board: search `board verify production completion`.
- Combine systems into a design: read `patterns`.

## Find and fetch only what you need

- `knowledge_search({ queries: ["inventory transport", "previous space"], limit: 6 })` takes independent English queries; not every word must match.
- Pass an entry of `structuredContent.reads` straight to `callTool`; it reads the complete matched section.
- Combine several returned ranges into one `excerpts` array. Line numbers belong to the running build; rediscover after a Studio update.

## Connection diagnosis

Hint: MCP_DISABLED STUDIO_STORAGE_UNAVAILABLE MCP_INITIALIZATION_FAILED connection Local MCP HTTP 503 status

- `GET /api/mcp/status` answers even while Local MCP is disabled and reports `projectOpen`.
- HTTP 503 `MCP_DISABLED`: ask the user to enable Local MCP in **Studio > MCP**.
- `STUDIO_STORAGE_UNAVAILABLE` / `MCP_INITIALIZATION_FAILED`: inspect diagnostics, then retry.
- No open project still permits knowledge and schema reads. A stopped Studio answers nothing.

## Working rules

- Work only on the project open in Studio. Copy existing UIDs from reads; never guess them.
- Inspect shapes with `schema({ format: "text", id, resolveDepth: 0 })`; use `format: "json"` for exact admission. Schemas, not examples, decide validity.
- Every saved write needs the `token` from the read or receipt you prepared it from. Success returns the next token in `structuredContent.token`; chain it directly. Studio autosaves accepted writes.
- On `STALE_PROJECT_SNAPSHOT`, reread and prepare the change again. Never retry the same payload blindly. A token is invalidated by any other write, a Refresh (even at the same revision) or a project switch. A receipt is not a lock.
- Request limits: 1 MiB body, 10,000 argument members, 100,000 elements and depth 64 inside `input`. Split large changes; an oversized request returns HTTP 413 and a rejected call never writes.
- Invalid input returns `INVALID_JSON` or `INVALID_TOOL_INPUT` with `issues[{ path, message }]` (at most 20, plus `omittedIssues`); fix the listed paths and resend with the same token.
- Writes replace each supplied value completely. Read first, keep unchanged peers, then write.
- Large create/edit payloads are a JSON string in `input`; Board, Note and simple guarded tools take direct arguments.
- Every saved authoring write resets an open Board's runtime. Note writes do not.
- For small logic changes use `item_section_read` + `edit_item_sections` (topic `authoring-logic`), not whole-Item patches.
- An authored relationship proves a possibility, not runtime feasibility. Check Board capacity, Rules, materials and return routes, then prove it on the Board (topic `board`).
- Design from the requested theme and player decisions. Examples show engine primitives, not content to copy.

## UIDs

Hint: uid generated supply fresh random u32 IdSchema number collision

Every definition UID is a JSON number, a positive u32 (1–4294967295). Strings such as `"spoil"` are rejected. Board `itemId`, `jobId` and runtime Space IDs are different: live integers valid only until the next authoring write or reset.

| UID | Who chooses | Returned in / uniqueness |
| --- | --- | --- |
| Item | server (`create_item`) | receipt `itemUids` |
| Space | server (`create_space`) | receipt `spaceUid` |
| Atmosphere (+ preset phases) | server (`create_atmosphere`) | receipt `atmosphereUid` |
| Material | server (`create_materials`) | receipt `materialUids` |
| Artwork | server (`artwork_import`) | receipt `artworkId` |
| Note | server (`create_note`) | receipt `noteId` |
| Production Line | you | unique across the whole project |
| Interval, Interaction, Condition, Condition group | you | unique on that Item (groups across all its Conditions) |
| Atmosphere phase you add | you | unique in that Atmosphere |
| Group, Counter, Music playlist | you (`edit_project`) | unique in that project catalogue |

- Choose a fresh UID as a random integer in 1–4294967295 that appears nowhere in the project reads you hold; Studio allocates the same way. Never use 0, sequential guesses or strings.
- An Item `counters` entry and every gate reuse an existing UID; they are references, not new identities.
- A deleted UID may be reused.

## Spaces in one paragraph

Spaces are named definitions. Author `{ type: "space", spaceUid }` for the shared global instance or `{ type: "inventory", spaceUid }` for the room owned by an exact Item instance. Details: `gameplay-spaces`.
