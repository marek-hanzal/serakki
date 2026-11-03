import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import type { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";
import type { StateSchema } from "~/game-persistence/schema/StateSchema";

const fromRuntimeItemFn = ({ item }: { readonly item: RuntimeItemSchema.Type }) => ({
	id: item.id,
	itemUid: item.item.uid,
	location: item.location,
	...(item.reactions === undefined
		? {}
		: {
				reactions: structuredClone(item.reactions),
			}),
	...(item.reactionSequence === undefined
		? {}
		: {
				reactionSequence: item.reactionSequence,
			}),
	...(item.lineSelectionLocks === undefined
		? {}
		: {
				lineSelectionLocks: structuredClone(item.lineSelectionLocks),
			}),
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
		entrySeen: runtime.entrySeen ?? false,
		time: runtime.time,
		...(runtime.spaceSimulationCursor === undefined
			? {}
			: {
					spaceSimulationCursor: runtime.spaceSimulationCursor,
				}),
		...(runtime.atmosphereBySpace === undefined
			? {}
			: {
					atmosphereBySpace: runtime.atmosphereBySpace,
				}),
		simpleMode: runtime.simpleMode ?? false,
		cheats: {
			...runtime.cheats,
		},
		currentSpace: runtime.currentSpace,
		...(runtime.currentPlaylistUid === undefined
			? {}
			: {
					currentPlaylistUid: runtime.currentPlaylistUid,
				}),
		...(runtime.previousSpace === undefined
			? {}
			: {
					previousSpace: runtime.previousSpace,
				}),
		spaceUidByInstance: runtime.spaceUidByInstance,
		...(runtime.spaceExecutionByInstance === undefined
			? {}
			: {
					spaceExecutionByInstance: structuredClone(runtime.spaceExecutionByInstance),
				}),
		items,
		jobs: runtime.jobs,
		jobQueue: runtime.jobQueue,
		...(Object.keys(runtime.defaultProductionByOwnerItemId).length === 0
			? {}
			: {
					defaultProductionByOwnerItemId: {
						...runtime.defaultProductionByOwnerItemId,
					},
				}),
	} satisfies StateSchema.Type;
};
