import { Effect } from "effect";

import type { IdSchema } from "~/game-value/schema/IdSchema";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import type { BoardLocationSchema } from "~/item-location/schema/BoardLocationSchema";
import { createRevisionFx } from "~/item-revision/fx/createRevisionFx";
import type { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";
import { createCounterStatesFn } from "~/counter/fn/createCounterStatesFn";
import { createReactionStatesFn } from "~/reaction/fn/createReactionStatesFn";

interface CreateRuntimeItemProps {
	id: IdSchema.Type;
	item: ItemSchema.Type;
	location: BoardLocationSchema.Type;
}

/**
 * Creates one fully hydrated runtime item with its initial revision.
 */
export const createRuntimeItemFx = Effect.fnUntraced(function* ({
	id,
	item,
	location,
}: CreateRuntimeItemProps) {
	const revision = yield* createRevisionFx();
	const intervals = item.interval ?? [];
	return {
		id,
		item,
		location,
		counters: createCounterStatesFn(item.counters ?? []),
		reactions: createReactionStatesFn(item.reactions ?? []),
		schedule:
			intervals.length === 0
				? undefined
				: Object.fromEntries(
						intervals.map((timer) => [
							timer.uid,
							{
								remainingMs: timer.intervalMs,
								pulseSequence: 0,
							},
						]),
					),
		revision,
	} satisfies RuntimeItemSchema.Type;
});
