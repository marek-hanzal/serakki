import { Data } from "effect";

export class EntitlementError extends Data.TaggedError("EntitlementError")<{
	readonly reason: "unavailable" | "forbidden";
}> {
	override get message(): string {
		return this.reason === "forbidden"
			? "This feature is not available for your account."
			: "Your entitlements are unavailable.";
	}
}
