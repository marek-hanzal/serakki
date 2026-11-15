import { CheatModeFx } from "~/game-runtime/context/CheatModeFx";
import { OutcomeRuntimeFx } from "~/outcome/context/OutcomeRuntimeFx";
import { Effect, Layer } from "effect";

import { GameConfigFx } from "~/game-config/context/GameConfigFx";
import type { GameConfig } from "~/game-config/type/GameConfig";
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
import { applyInteractionRuntimeFx } from "~/item-apply-receive/fx/applyInteractionRuntimeFx";
import { ConditionPlansFx } from "~/condition/context/ConditionPlansFx";
import { compileConditionPlansFn } from "~/condition/fn/compileConditionPlansFn";
import { RuntimeIdAllocatorFx } from "~/runtime-identity/context/RuntimeIdAllocatorFx";
import { makeRuntimeIdAllocatorFx } from "~/runtime-identity/fx/makeRuntimeIdAllocatorFx";
import { createGameRandomStateFx } from "~/game-random/fx/createGameRandomStateFx";
import type { GameRandomStateSchema } from "~/game-random/schema/GameRandomStateSchema";
import { CheckpointSchema } from "~/game-persistence/schema/CheckpointSchema";
import { fromStateFx } from "~/game-persistence/fx/fromStateFx";

interface GameRuntimeLayerProps {
	config: GameConfig;
	checkpoint?: CheckpointSchema.Type;
	random?: GameRandomStateSchema.Type;
	cheatsEnabledFx?: Effect.Effect<boolean>;
}

/** Builds the one canonical runtime store and its read-only projections. */
export const GameRuntimeLayerFx = ({
	config,
	checkpoint,
	random,
	cheatsEnabledFx = Effect.succeed(false),
}: GameRuntimeLayerProps) => {
	const configLayer = Layer.succeed(GameConfigFx, config);
	const identityLayer = Layer.effect(
		RuntimeIdAllocatorFx,
		makeRuntimeIdAllocatorFx(checkpoint?.identityCursor ?? 0),
	);
	const itemIndexLayer = Layer.effect(RuntimeItemIndexFx, createRuntimeItemIndexFx());
	const validationLayer = Layer.effect(RuntimeValidationFx, createRuntimeValidationFx());
	const conditionPlansLayer = Layer.sync(ConditionPlansFx, () => compileConditionPlansFn(config));
	const initialFx = Effect.gen(function* () {
		if (checkpoint === undefined) return yield* fromConfigFx();
		const admitted = CheckpointSchema.safeParse(checkpoint);
		if (!admitted.success) return yield* Effect.fail(admitted.error);
		return yield* fromStateFx({
			state: admitted.data.state,
		});
	});
	const runtimeStoreLayer = Layer.effect(
		RuntimeStoreFx,
		initialFx.pipe(
			Effect.flatMap((runtime) =>
				Effect.gen(function* () {
					return {
						sequence: checkpoint?.sequence ?? 0,
						previousRuntime: null,
						runtime,
						random: checkpoint?.random ?? random ?? (yield* createGameRandomStateFx()),
						events: [],
					} satisfies CommittedTransitionSchema.Type;
				}),
			),
			Effect.flatMap(makeRuntimeStoreFx),
		),
	).pipe(Layer.provide(Layer.mergeAll(configLayer, validationLayer, identityLayer)));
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
			})),
		),
	).pipe(Layer.provide(runtimeStoreLayer));

	const outcomeLayer = Layer.succeed(OutcomeRuntimeFx, {
		applyInteractionFx: applyInteractionRuntimeFx,
	});

	return Layer.mergeAll(
		Layer.succeed(CheatModeFx, cheatsEnabledFx),
		configLayer,
		identityLayer,
		itemIndexLayer,
		validationLayer,
		conditionPlansLayer,
		outcomeLayer,
		runtimeStoreLayer,
		runtimeReadLayer,
		committedTransitionsLayer,
	);
};
