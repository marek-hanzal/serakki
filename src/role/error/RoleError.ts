import { Data } from "effect";

export class RoleError extends Data.TaggedError("RoleError")<{
	readonly message: string;
	readonly cause: unknown;
}> {}
