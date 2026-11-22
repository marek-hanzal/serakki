# Serakki knowledge: start here

`knowledge()` returns this overview. Topics are listed in the index below; `gameplay` lists engine subtopics. Knowledge and `schema` reads need no open project.

## Start from the task

- Create an Item (artwork → Material → Item → Space → Board): read `authoring-items` → Create a new Item end to end.
- Add or lay out a Space: read `authoring-spaces`.
- Edit an Item field: search `change item description`.
- Edit one Condition, Counter, recipe or Interval: read `authoring-logic`.
- Find Items across the project: `item_collection` with `query`. Exact references to one Item: `item_delete_impact`.
- Build readiness: search `project build blockers warnings`.
- Verify a recipe on the live Board: search `board verify production completion`.
- Combine systems into a design: read `patterns`.

## Find and fetch only what you need

- `knowledge_search({ queries: ["inventory transport", "previous space"], limit: 6 })` takes independent English queries; not every word must match.
- Each hit's `Read:` line is a ready `knowledge` call for the complete matched section; `Full topic:` names the whole guide's resource.
- Combine several returned ranges into one `excerpts` array. Line numbers belong to the running build; rediscover after a Studio update.

## Connection diagnosis

Hint: STUDIO_STORAGE_UNAVAILABLE MCP_INITIALIZATION_FAILED connection Local MCP HTTP 503

- Local MCP runs whenever Studio runs.
- HTTP 503 `STUDIO_STORAGE_UNAVAILABLE` / `MCP_INITIALIZATION_FAILED`: ask the user to check diagnostics and restart Studio.
- No open project still permits knowledge and schema reads. A stopped Studio answers nothing.

## Results and tokens

Hint: result JSON text token receipt error code isError suggestions next page

- Every result except knowledge Markdown is one compact JSON document in a single text block; Artwork previews and Board screenshots add PNG image blocks after it. There is no `structuredContent`.
- Reads of the open project carry `token`; every successful write returns a receipt with the next `token`. Chain it directly.
- A failure sets `isError` and its JSON is `{ error: { code, message, … } }`; a failed Board batch returns its receipt instead (`board`). An unknown Item UID or schema id adds `suggestions`: up to three exact read calls.
- Collections return `{ token, total, page, totalPages, next? }` plus their entries; pass `next` straight to `callTool` for the following page.
- Arguments of direct-argument tools that fail their input schema are rejected by the MCP SDK as plain text before the tool runs.
- The examples decode results with this helper:

```js
function jsonDocument(response) {
  const text = response.content[0].text;
  if (response.isError) throw new Error(text); // JSON error, or plain SDK text
  return JSON.parse(text);
}
```

## Working rules

- Work only on the project open in Studio. Copy existing UIDs from reads; never guess them.
- Inspect shapes with `schema({ id })`; `pointer` selects one fragment of a large schema and `resolveDepth` expands its `$ref`s. Schemas, not examples, decide validity.
- Every saved write needs the `token` from the read or receipt you prepared it from. Studio autosaves accepted writes.
- On `STALE_PROJECT_SNAPSHOT`, reread and prepare the change again. Never retry the same payload blindly. A token is invalidated by any other write, a Refresh (even at the same revision) or a project switch. A receipt is not a lock.
- Request limits: 1 MiB body, 10,000 argument members, 100,000 elements and depth 64 inside `input`. Split large changes; an oversized request returns HTTP 413 and a rejected call never writes.
- Invalid `input` JSON fails with `error.code` `INVALID_JSON` or `INVALID_TOOL_INPUT` and `issues[{ path, message }]` (at most 20, plus `omittedIssues`); fix the listed paths and resend with the same token.
- Writes replace each supplied value completely. Read first, keep unchanged peers, then write.
- Large create/edit payloads are a JSON string in `input`; Board and simple guarded tools take direct arguments.
- Every saved authoring write resets an open Board's runtime.
- For small logic changes read and edit single entries with `item_read({ itemUid, at, uid })` and `edit_items` `edits` (topic `authoring-logic`), not whole-field patches.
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
| Production Line | you | unique across the whole project |
| Interval, Interaction, Condition, Condition group | you | unique on that Item (groups across all its Conditions) |
| Atmosphere phase you add | you | unique in that Atmosphere |
| Group, Counter, Music playlist | you (`edit_project`) | unique in that project catalogue |

- Choose a fresh UID as a random integer in 1–4294967295 that appears nowhere in the project reads you hold; Studio allocates the same way. Never use 0, sequential guesses or strings.
- An Item `counters` entry and every gate reuse an existing UID; they are references, not new identities.
- A deleted UID may be reused.

## Spaces in one paragraph

Spaces are named definitions. Author `{ type: "space", spaceUid }` for the shared global instance or `{ type: "inventory", spaceUid }` for the room owned by an exact Item instance. Details: `gameplay-spaces`.
