import { Data } from "effect";

export class GameIncidentStorageError extends Data.TaggedError("GameIncidentStorageError")<{
	readonly cause: unknown;
}> {
	override get message(): string {
		return "Game incident storage failed.";
	}
}
