import { Effect } from "effect";

import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import { ItemMovementHoldConflictError } from "~/item-interaction/error/ItemMovementHoldConflictError";

/** Releases the exact movement hold inside an item operation candidate, before its outcomes execute. */
export const releaseItemMovementHoldRuntimeFx = Effect.fn("releaseItemMovementHoldRuntimeFx")(
	function* ({
		runtime,
		itemId,
		holdId,
	}: {
		readonly runtime: RuntimeSchema.Type;
		readonly itemId: IdSchema.Type;
		readonly holdId?: IdSchema.Type;
	}) {
		if (holdId === undefined) return runtime;
		const item = runtime.items.find((candidate) => candidate.id === itemId);
		if (item?.movementHoldId !== holdId)
			return yield* Effect.fail(
				new ItemMovementHoldConflictError({
					itemId,
					holdId,
				}),
			);
		return {
			...runtime,
			items: runtime.items.map((candidate) =>
				candidate.id === itemId
					? {
							...candidate,
							movementHoldId: undefined,
						}
					: candidate,
			),
		};
	},
);
