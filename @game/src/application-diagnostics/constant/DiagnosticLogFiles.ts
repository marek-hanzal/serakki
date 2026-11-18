/** Canonical diagnostic file layout used by every Game host. */
export const DiagnosticLogFiles = {
	directory: "diagnostics",
	localApplication: "application.md",
	studioMcp: "studio-mcp.md",
	application: "support.md",
	lastGame: "last-game.json",
	session: "support.jsonl",
} as const;
