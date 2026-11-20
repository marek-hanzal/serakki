/**
 * Fixed disposable files written for the most recent failed installed-game session.
 *
 * Publication protocol shared by the Game writer (`writeLatestGameIncidentFx`) and the CLI
 * readers (`game replay`, `diagnostics slice`): native admission serializes writers; the
 * complete capture is prepared in a sibling directory before `latest/` changes; publication
 * removes `.complete` first and renames a fresh unique completion token into place last.
 * Readers copy the bundle and require the same nonempty token before and after reading, so
 * unmarked captures and captures whose file set, identity, size or mtime changed are
 * rejected. Preparation failure keeps the previous capture; interrupted publication leaves
 * no incident until the next success (not a power-loss guarantee). A later fatal failure
 * overwrites the capture. `game.json` is a diagnostic snapshot, not a project or
 * distribution format.
 */
export const GameIncidentFiles = {
	directory: "latest",
	complete: ".complete",
	game: "game.json",
	save: "save.serasave",
	incident: "incident.md",
	failure: "failure.md",
	history: "history.md",
	runtimeState: "runtime-state.md",
} as const;
