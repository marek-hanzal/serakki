import { Effect } from "effect";

import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import { ItemHoldConflictError } from "~/item-interaction/error/ItemHoldConflictError";

/** Releases the exact Item hold inside an item operation candidate, before its outcomes execute. */
export const releaseItemHoldRuntimeFx = Effect.fnUntraced(function* ({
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
	if (item?.itemHoldId !== holdId)
		return yield* Effect.fail(
			new ItemHoldConflictError({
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
						itemHoldId: undefined,
					}
				: candidate,
		),
	};
});
