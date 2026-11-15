import type { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";
import type { StateItemSchema } from "~/game-persistence/schema/StateItemSchema";

/** Projects the captured Item itself; terminal receipts never read a newer world. */
export const fromRuntimeItemFn = (item: RuntimeItemSchema.Type): StateItemSchema.Type => ({
	id: item.id,
	revision: item.revision,
	itemUid: item.item.uid,
	location: item.location,
	...(item.itemHoldId === undefined
		? {}
		: {
				itemHoldId: item.itemHoldId,
			}),

	...(item.counters === undefined
		? {}
		: {
				counters: structuredClone(item.counters),
			}),
	...(item.schedule === undefined
		? {}
		: {
				schedule: {
					...item.schedule,
				},
			}),
});
