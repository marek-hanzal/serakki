import { ItemStackFx } from "~/item-stack/context/ItemStackFx";
import { createItemStackRuntimeFx } from "~/item-stack/fx/createItemStackRuntimeFx";
import { Effect, Layer } from "effect";

import { GameConfigFx } from "~/game-config/context/GameConfigFx";
import type { GameConfig } from "~/game-config/type/GameConfig";
import { assertRuntimeFx } from "~/game-runtime/fx/assertRuntimeFx";
import { CommittedTransitionsFx } from "~/game-runtime/context/CommittedTransitionsFx";
import { RuntimeFx } from "~/game-runtime/context/RuntimeFx";
import { fromConfigFx } from "~/game-runtime/fx/fromConfigFx";
import { makeRuntimeStoreFx } from "~/game-runtime/fx/makeRuntimeStoreFx";
import { RuntimeStoreFx } from "~/game-runtime/context/RuntimeStoreFx";
import type { CommittedTransitionSchema } from "~/game-runtime/schema/CommittedTransitionSchema";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import { MergeRuntimeFx } from "~/item-merge/context/MergeRuntimeFx";
import { applyMergeRuntimeFx } from "~/item-merge/fx/applyMergeRuntimeFx";

interface GameRuntimeLayerProps {
	config: GameConfig;
	initialRuntime?: RuntimeSchema.Type;
}

/** Builds the one canonical runtime store and its read-only projections. */
export const GameRuntimeLayerFx = ({ config, initialRuntime }: GameRuntimeLayerProps) => {
	const configLayer = Layer.succeed(GameConfigFx, config);
	const runtimeStoreLayer = Layer.effect(
		RuntimeStoreFx,
		(initialRuntime === undefined
			? fromConfigFx()
			: assertRuntimeFx({
					runtime: initialRuntime,
				})
		).pipe(
			Effect.map(
				(runtime): CommittedTransitionSchema.Type => ({
					sequence: 0,
					previousRuntime: null,
					runtime,
					events: [],
				}),
			),
			Effect.flatMap(makeRuntimeStoreFx),
			Effect.provide(configLayer),
		),
	);
	const runtimeReadLayer = Layer.effect(
		RuntimeFx,
		RuntimeStoreFx.pipe(
			Effect.map((store) => ({
				read: store.read.pipe(Effect.map((transition) => transition.runtime)),
			})),
		),
	).pipe(Layer.provide(runtimeStoreLayer));
	const committedTransitionsLayer = Layer.effect(
		CommittedTransitionsFx,
		RuntimeStoreFx.pipe(
			Effect.map((store) => ({
				changes: store.changes,
				read: store.read,
				readUnsafeFn: store.readUnsafeFn,
				ref: store.ref,
			})),
		),
	).pipe(Layer.provide(runtimeStoreLayer));

	const itemStackLayer = Layer.effect(ItemStackFx, createItemStackRuntimeFx());
	// Merge captures the same session's Stack capability; neither capability mirrors Runtime.
	const mergeLayer = Layer.effect(
		MergeRuntimeFx,
		Effect.gen(function* () {
			const itemStack = yield* ItemStackFx;
			return {
				applyFx: (props) =>
					applyMergeRuntimeFx(props).pipe(Effect.provideService(ItemStackFx, itemStack)),
			};
		}),
	).pipe(Layer.provide(itemStackLayer));

	return Layer.mergeAll(
		configLayer,
		itemStackLayer,
		mergeLayer,
		runtimeStoreLayer,
		runtimeReadLayer,
		committedTransitionsLayer,
	);
};
