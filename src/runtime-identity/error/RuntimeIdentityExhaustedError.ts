import { Data } from "effect";

export class RuntimeIdentityExhaustedError extends Data.TaggedError(
	"RuntimeIdentityExhaustedError",
)<{
	readonly cursor: number;
}> {}
