import { match } from "ts-pattern";
import type { MoveBlockedError } from "~/item-move/error/MoveBlockedError";
import type { OutcomeBlock } from "~/outcome/type/OutcomeBlock";

/** Only the two known Outcome failure shapes carry a movement selection. */
export const readBlockedMoveFn = (error: OutcomeBlock): MoveBlockedError | undefined =>
	match(error)
		.with(
			{
				_tag: "MoveBlockedError",
			},
			(error) => error,
		)
		.with(
			{
				_tag: "ItemOutcomeInteractionUnavailableError",
				cause: {
					_tag: "MoveBlockedError",
				},
			},
			({ cause }) => cause,
		)
		.otherwise(() => undefined);
