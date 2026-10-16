import { Data } from "effect";

export class GameSaveStorageError extends Data.TaggedError("GameSaveStorageError")<{
	readonly operation: string;
	readonly cause: unknown;
}> {
	override get message(): string {
		return `Game save storage operation failed: ${this.operation}`;
	}
}
