import { Data } from "effect";

export class UserDataAccessError extends Data.TaggedError("UserDataAccessError")<{
	readonly reason: "configuration" | "identity";
}> {
	override get message(): string {
		return "User data access is unavailable.";
	}
}
