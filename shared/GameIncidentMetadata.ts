/** Fixed disposable files written for the most recent failed installed-game session. */
export const GameIncidentFiles = {
	directory: "latest",
	game: "game.json",
	save: "save.serasave",
	incident: "incident.md",
	failure: "failure.md",
	history: "history.md",
	runtimeState: "runtime-state.md",
} as const;
