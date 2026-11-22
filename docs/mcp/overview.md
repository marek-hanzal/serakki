# Serakki knowledge: start here

## Start from the task

- Create an Item (artwork → Material → Item → Space → Board): `authoring-items`, section `Create a new Item end to end`.
- Add or lay out a Space: `authoring-spaces`.
- Edit one Item field: `authoring-items`, section `Change one Item description without replacing its behavior`.
- Edit one Condition, Counter, recipe or Interval: `authoring-logic`.
- Find Items across the project: `item_collection` with `query`. Exact references to one Item: `item_delete_impact`.
- Build readiness: `authoring-project`, section `Check a project before Build`.
- Verify a recipe on the live Board: `board`, section `Cookbook: typed live proof`.
- Engine semantics before combining systems: the `gameplay-*` topics; combined designs: `patterns`.

## Connection diagnosis

- Local MCP runs whenever Studio runs.
- HTTP 503 `STUDIO_STORAGE_UNAVAILABLE` / `MCP_INITIALIZATION_FAILED`: ask the user to check diagnostics and restart Studio.
- No open project still permits knowledge and schema reads. A stopped Studio answers nothing.

## Results and tokens

The examples decode results with this helper:

```js
function jsonDocument(response) {
  const text = response.content[0].text;
  if (response.isError) throw new Error(text); // JSON error, or plain SDK text
  return JSON.parse(text);
}
```

## Working rules

- Work only on the project open in Studio. Copy existing UIDs from reads; never guess them.
- Schemas read through `schema`, not examples, decide validity.
- Use the `token` of the read or receipt you prepared a write from; Studio autosaves accepted writes. On `STALE_PROJECT_SNAPSHOT`, reread and prepare the change again. Never retry the same payload blindly. A token is invalidated by any other write, a Refresh (even at the same revision) or a project switch. A receipt is not a lock.
- Split large changes. A request body above 1 MiB returns HTTP 413; tool arguments above 10,000 members fail as JSON-RPC InvalidParams; serialized `input` above 100,000 elements or nesting depth 64 fails as `INVALID_TOOL_INPUT`. A rejected call never writes, so after `INVALID_JSON` or `INVALID_TOOL_INPUT` fix the listed `issues` and resend with the same token.
- Writes replace each supplied value completely. Read first, keep unchanged peers, then write.
- Every saved authoring write resets an open Board's runtime.
- For small logic changes read and edit single entries with `item_read({ itemUid, at, uid })` and `edit_items` `edits` (topic `authoring-logic`), not whole-field patches.
- An authored relationship proves a possibility, not runtime feasibility. Check Board capacity, Rules, materials and return routes, then prove it on the Board (topic `board`).
- Design from the requested theme and player decisions. Examples show engine primitives, not content to copy.

## UIDs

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
