import { Data } from "effect";

export class DatabaseMigrationError extends Data.TaggedError("DatabaseMigrationError")<{
	readonly message: string;
	readonly cause: unknown;
}> {}
