import { Data } from "effect";

export class ProjectSqlError extends Data.TaggedError("ProjectSqlError")<{
	readonly message: string;
}> {}
