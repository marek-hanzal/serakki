import { Data } from "effect";
import type { IdSchema } from "~/game-value/schema/IdSchema";

/** A live Self cannot make progress. Only its own first automatic choice may survive rollback. */
export class MoveBlockedError extends Data.TaggedError("MoveBlockedError")<{
	readonly itemId: IdSchema.Type;
	readonly itemUid: IdSchema.Type;
	readonly reason: "held" | "not-on-board" | "no-profile" | "no-route" | "no-interaction";
	readonly selection?: MoveBlockedError.Selection;
}> {}

export namespace MoveBlockedError {
	export interface Selection {
		readonly previousMoveUid?: IdSchema.Type;
		readonly selectedMoveUid?: IdSchema.Type;
	}
}
