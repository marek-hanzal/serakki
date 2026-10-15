import { Data } from "effect";

export class PostgresGameSaveStorageError extends Data.TaggedError("PostgresGameSaveStorageError")<{
	readonly operation: string;
	readonly cause: unknown;
}> {}
