/** The first unrecoverable background failure of one exact GameSession. */
export class GameSessionFatalError extends Error {
	readonly source: GameSessionFatalError.Source;

	constructor({
		source,
		cause,
	}: {
		readonly source: GameSessionFatalError.Source;
		readonly cause: unknown;
	}) {
		super(
			`Game session failed during ${source}: ${
				cause instanceof Error ? cause.message : String(cause)
			}`,
			{
				cause,
			},
		);
		this.name = "GameSessionFatalError";
		this.source = source;
	}
}

export namespace GameSessionFatalError {
	export type Source = "autosave" | "presentation" | "runtime" | "subscription" | "tick" | "ui";
}
