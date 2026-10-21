/** Canonical diagnostic file layout and rotation limits, shared by every host. */
export const DiagnosticLogFiles = {
	directory: "diagnostics",
	localApplication: "application.md",
	studioMcp: "studio-mcp.md",
	application: "support.md",
	lastGame: "last-game.json",
	session: "support.jsonl",
} as const;
export const DiagnosticLogMaxBytes = 5 * 1_024 * 1_024;
export const DiagnosticLogMaxArchives = 4;
