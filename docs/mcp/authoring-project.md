# Project configuration and Refresh

## Project sections, audio and initial Spaces

Hint: project_json edit_project audio_collection music sfx start initialSpaceUids defaultSpaceSize playlist sfx events fallback dimensions revision

- `project_json` returns non-Item config (meta, resource roles, Materials, Groups, Counters, Music, SFX, Spaces, start, cursors) plus the token. Items, translations and unset optional audio are absent.
- `project_json({ section: "meta" })` reads one section under `config`; an unset optional section returns empty `config`.
- `edit_project` replaces each supplied top-level section whole; there is no nested merge. Copy the section, change it, send it all back.
- `null` clears optional `music` / `sfx`. `meta.id` is immutable.
- Prefer the focused Space and Material tools over replacing `spaces` or `materials`.
- `meta.defaultSpaceSize` (an `edit_project` `meta` patch) only changes the size of Spaces created later.
- Starting Spaces: `authoring-spaces` → Starting Space.

### Music and SFX

- Find audio UIDs with `audio_collection({ type: "music" | "sfx" })`.
- Playlists: `patch.music.playlists[playlistUid] = { title, tracks: [musicUid, …] }`. The Music patch replaces all Music config: keep peer playlists and `defaultPlaylistUid`.
- Omit `music.defaultPlaylistUid` for a silent start. An empty playlist is the way to select silence from an Outcome.
- SFX assignments live in `patch.sfx.events`.
- Audio import and preview are manual Studio operations. Playback semantics: `gameplay-outcomes` → Background playlists.

## Check a project before Build

Hint: validate_project project build preflight blockers warnings diagnostics unreachable dangling orphan unused

1. Run `validate_project({ format: "json" })`. It applies Studio Build rules to the accepted project.
2. Report `projectId`, `revision`, error and warning counts, and each error's `code` and exact `path` array.
3. Errors block Build; warnings are advisory. Add `includeWarnings: true` only for a targeted warning review (large output).
   Item warnings: `item:unreachable` means no starting Space Board, Outcome or runnable recipe ever brings the Item into play; `item:dangling` means nothing places, produces or selects it and it owns no Line, Interval or interaction. Fix a finding with a placement or producer, or delete the Item. Conditions are ignored, so a missing warning does not prove an Item can appear.
4. For a handoff, add `publishReport: true` and share `structuredContent.reportUri` (valid while the project stays open in a running Studio).

## External-file Refresh

Hint: refresh_project external files disk drafts revision

- Prefer MCP tools to editing project files. If external edits are unavoidable, stop all other writers and finish them first.
- `refresh_project({})` reloads source and resources from disk, discards **all unsaved Studio drafts** and resets the Board, even at an unchanged revision. Closing and reopening the project is not equivalent.
- Keep `meta.id` unchanged. Refresh does not merge concurrent edits.
- On timeout or cancellation the outcome is uncertain: inspect state before retrying.
- Use the returned token next, and reread any identity the external edit could have changed.

## Cursor overrides

Hint: cursors cursor hotspot artwork

- `cursors` is a required map; replace it whole through `edit_project`, e.g. `patch: { cursors: { default: { artwork: "<Artwork UID>", hotspotX: 8, hotspotY: 4 } } }`.
- Hotspots are percentages (0–100) from the square image's left/top edge.
- Slots: `default`, `grab`, `action`, `back`, `wait`, `pan`, `drag`, `drag-apply-receive`, `drag-swap`, `blocked`, `edge-left`, `edge-right`, `edge-up`, `edge-down`. Unknown keys reject.
- `cursors: {}` restores all built-in cursors. Include every override you want to keep.
- Use a centred hotspot (50/50) for `pan`. The game rotates `wait` artwork around its hotspot.
- Cursor artwork is ordinary square Artwork; clear the assignment before deleting it.
