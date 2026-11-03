import { Effect } from "effect";
import { assertRuntimeFx } from "~/game-runtime/fx/assertRuntimeFx";
import { resolveItemFx } from "~/item-resolution/fx/resolveItemFx";
import { createRevisionFx } from "~/item-revision/fx/createRevisionFx";
import type { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import type { StateSchema } from "~/game-persistence/schema/StateSchema";
import type { StateItemSchema } from "~/game-persistence/schema/StateItemSchema";

interface FromStateProps {
	state: StateSchema.Type;
}

const fromStateItemFx = Effect.fnUntraced(function* (state: StateItemSchema.Type) {
	const item = yield* resolveItemFx({
		itemUid: state.itemUid,
	});

	return {
		id: state.id,
		item,
		location: state.location,
		interactionSequence: state.interactionSequence,
		inventories: state.inventories,
		schedule: state.schedule,
		counters: state.counters,
		reactions: state.reactions,
		reactionSequence: state.reactionSequence,
		lineSelectionLocks: state.lineSelectionLocks,
		revision: yield* createRevisionFx(),
	} satisfies RuntimeItemSchema.Type;
});

/**
 * Hydrates serializable state into one validated runtime.
 *
 * Canonical item definitions are rebound from the loaded config and every item
 * receives a fresh session revision. Persisted identities and job ownership stay
 * stable, but stale command tokens cannot survive a save/load boundary.
 */
export const fromStateFx = Effect.fn("fromStateFx")(function* ({ state }: FromStateProps) {
	const items = yield* Effect.forEach(state.items, fromStateItemFx);
	return yield* assertRuntimeFx({
		runtime: {
			time: state.time,
			...(state.spaceSimulationCursor === undefined
				? {}
				: {
						spaceSimulationCursor: state.spaceSimulationCursor,
					}),
			...(state.atmosphereBySpace === undefined
				? {}
				: {
						atmosphereBySpace: state.atmosphereBySpace,
					}),
			entrySeen: state.entrySeen ?? false,
			simpleMode: state.simpleMode ?? false,
			cheats: {
				...state.cheats,
			},
			currentSpace: state.currentSpace,
			...(state.currentPlaylistUid === undefined
				? {}
				: {
						currentPlaylistUid: state.currentPlaylistUid,
					}),
			...(state.previousSpace === undefined
				? {}
				: {
						previousSpace: state.previousSpace,
					}),
			spaceUidByInstance: state.spaceUidByInstance,
			...(state.spaceExecutionByInstance === undefined
				? {}
				: {
						spaceExecutionByInstance: structuredClone(state.spaceExecutionByInstance),
					}),
			items,
			jobs: state.jobs,
			jobQueue: state.jobQueue,
			defaultProductionByOwnerItemId: {
				...(state.defaultProductionByOwnerItemId ?? {}),
			},
		} satisfies RuntimeSchema.Type,
	});
});
