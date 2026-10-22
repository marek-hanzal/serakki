import { Data } from "effect";

export class PurchaseContractNoticeError extends Data.TaggedError("PurchaseContractNoticeError")<{
	readonly reason: "pending" | "document" | "unavailable";
}> {
	override get message(): string {
		return this.reason === "pending"
			? "Your purchase confirmation is available. Please continue from its notification first."
			: "Your purchase confirmation notification is unavailable.";
	}
}
