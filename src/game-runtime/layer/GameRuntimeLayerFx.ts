import { OutcomeRuntimeFx } from "~/outcome/context/OutcomeRuntimeFx";
import { startLineRuntimeFx } from "~/production-job/fx/startLineRuntimeFx";
import { Effect, Layer } from "effect";

import { GameConfigFx } from "~/game-config/context/GameConfigFx";
import type { GameConfig } from "~/game-config/type/GameConfig";
import { assertRuntimeFx } from "~/game-runtime/fx/assertRuntimeFx";
import { CommittedTransitionsFx } from "~/game-runtime/context/CommittedTransitionsFx";
import { RuntimeFx } from "~/game-runtime/context/RuntimeFx";
import { RuntimeItemIndexFx } from "~/game-runtime/context/RuntimeItemIndexFx";
import { createRuntimeItemIndexFx } from "~/game-runtime/fx/createRuntimeItemIndexFx";
import { RuntimeValidationFx } from "~/game-runtime/context/RuntimeValidationFx";
import { createRuntimeValidationFx } from "~/game-runtime/fx/createRuntimeValidationFx";
import { fromConfigFx } from "~/game-runtime/fx/fromConfigFx";
import { makeRuntimeStoreFx } from "~/game-runtime/fx/makeRuntimeStoreFx";
import { RuntimeStoreFx } from "~/game-runtime/context/RuntimeStoreFx";
import type { CommittedTransitionSchema } from "~/game-runtime/schema/CommittedTransitionSchema";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import { applyInteractionRuntimeFx } from "~/item-apply-receive/fx/applyInteractionRuntimeFx";
import { ConditionPlansFx } from "~/condition/context/ConditionPlansFx";
import { compileConditionPlansFn } from "~/condition/fn/compileConditionPlansFn";

interface GameRuntimeLayerProps {
	config: GameConfig;
	initialRuntime?: RuntimeSchema.Type;
}

/** Builds the one canonical runtime store and its read-only projections. */
export const GameRuntimeLayerFx = ({ config, initialRuntime }: GameRuntimeLayerProps) => {
	const configLayer = Layer.succeed(GameConfigFx, config);
	const itemIndexLayer = Layer.effect(RuntimeItemIndexFx, createRuntimeItemIndexFx());
	const validationLayer = Layer.effect(RuntimeValidationFx, createRuntimeValidationFx());
	const conditionPlansLayer = Layer.sync(ConditionPlansFx, () => compileConditionPlansFn(config));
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
		),
	).pipe(Layer.provide(Layer.mergeAll(configLayer, validationLayer)));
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

	const outcomeLayer = Layer.succeed(OutcomeRuntimeFx, {
		applyInteractionFx: applyInteractionRuntimeFx,
		startProductionFx: startLineRuntimeFx,
	});

	return Layer.mergeAll(
		configLayer,
		itemIndexLayer,
		validationLayer,
		conditionPlansLayer,
		outcomeLayer,
		runtimeStoreLayer,
		runtimeReadLayer,
		committedTransitionsLayer,
	);
};
