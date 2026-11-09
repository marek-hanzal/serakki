import { Effect } from "effect";
import { GameConfigFx } from "~/game-config/context/GameConfigFx";
import { RuntimeInvalidError } from "~/game-runtime/error/RuntimeInvalidError";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { assertRuntimeFx } from "~/game-runtime/fx/assertRuntimeFx";
import { resolveItemFx } from "~/item-resolution/fx/resolveItemFx";
import { createRevisionFx } from "~/item-revision/fx/createRevisionFx";
import type { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import { StateSchema } from "~/game-persistence/schema/StateSchema";
import { match } from "ts-pattern";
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
export const fromStateFx = Effect.fn("fromStateFx")(function* ({ state: source }: FromStateProps) {
	const state = yield* match(StateSchema.safeParse(source))
		.with(
			{
				success: true,
			},
			({ data }) => Effect.succeed(data),
		)
		.with(
			{
				success: false,
			},
			({ error }) => Effect.fail(error),
		)
		.exhaustive();
	const items = yield* Effect.forEach(state.items, fromStateItemFx);
	const runtime = yield* assertRuntimeFx({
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
			items,
			jobs: state.jobs,
		} satisfies RuntimeSchema.Type,
	});
	const config = yield* GameConfigFx;
	const home = readSpaceInstanceIdFn({
		spaceUid: config.start.currentSpaceUid,
	});
	// Destroying a viewed Inventory must be able to return to this exact initialized instance.
	if (!Object.hasOwn(runtime.spaceUidByInstance, home))
		return yield* new RuntimeInvalidError({
			result: {
				issues: [
					{
						type: "space:inventory",
						space: home,
						path: [
							"spaceUidByInstance",
							home,
						],
						reason: "uninitialized-instance",
					},
				],
			},
		});
	return runtime;
});
