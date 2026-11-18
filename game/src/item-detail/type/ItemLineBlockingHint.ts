import type { IdSchema } from "~/game-value/schema/IdSchema";

/** A visible Line's deciding Condition and its authored text. */
export interface ItemLineBlockingHint {
	readonly hint: string;
	readonly conditionUid: IdSchema.Type;
}
