import { Data } from "effect";

export class LicenseError extends Data.TaggedError("LicenseError")<{
	readonly message: string;
	readonly cause: unknown;
}> {}
