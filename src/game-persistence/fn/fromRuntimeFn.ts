import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import type { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";
import type { StateSchema } from "~/game-persistence/schema/StateSchema";
import { readRuntimeStateFieldsFn } from "~/game-persistence/fn/readRuntimeStateFieldsFn";

const fromRuntimeItemFn = ({ item }: { readonly item: RuntimeItemSchema.Type }) => ({
	id: item.id,
	itemUid: item.item.uid,
	location: item.location,

	...(item.counters === undefined
		? {}
		: {
				counters: structuredClone(item.counters),
			}),
	...(item.inventories === undefined
		? {}
		: {
				inventories: item.inventories,
			}),
	...(item.interactionSequence === undefined
		? {}
		: {
				interactionSequence: item.interactionSequence,
			}),
	...(item.schedule === undefined
		? {}
		: {
				schedule: {
					...item.schedule,
				},
			}),
});
interface Props {
	runtime: RuntimeSchema.Type;
}

/**
 * Projects one hydrated runtime into serializable gameplay state.
 *
 * Runtime-only canonical objects and optimistic revisions are intentionally
 * omitted; hydration will resolve item definitions and mint new revisions for
 * the next session.
 */
export const fromRuntimeFn = ({ runtime }: Props) => {
	const items = runtime.items.map((item) =>
		fromRuntimeItemFn({
			item,
		}),
	);
	return {
		...readRuntimeStateFieldsFn(runtime),
		items,
		jobs: runtime.jobs,
	} satisfies StateSchema.Type;
};
