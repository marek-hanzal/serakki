import { settleRuntimeNavigationFn } from "~/game-runtime/fn/settleRuntimeNavigationFn";
import { Effect, Option } from "effect";

import { projectCommittedEngineFactsFn } from "~/game-event/fn/projectCommittedEngineFactsFn";
import type { EngineFact } from "~/game-event/type/EngineFact";
import { assertRuntimeFx } from "~/game-runtime/fx/assertRuntimeFx";
import { RuntimeFx } from "~/game-runtime/context/RuntimeFx";
import { RuntimeItemIndexFx } from "~/game-runtime/context/RuntimeItemIndexFx";
import type { CommittedTransitionSchema } from "~/game-runtime/schema/CommittedTransitionSchema";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import { RuntimeStoreFx } from "~/game-runtime/context/RuntimeStoreFx";
import { GameRandomFx } from "~/game-random/context/GameRandomFx";

type RuntimeUpdateResult<Result> =
	| readonly [
			Result,
			RuntimeSchema.Type,
	  ]
	| readonly [
			Result,
			RuntimeSchema.Type,
			readonly EngineFact[],
	  ];

export namespace modifyRuntimeWithTransitionFx {
	export type Update<Result, Error, Requirements> = (
		runtime: RuntimeSchema.Type,
	) => Effect.Effect<RuntimeUpdateResult<Result>, Error, Requirements>;
}

interface RuntimeModification<Value> {
	readonly result: Value;
	/** Exact transition committed by this mutation, or null when it changed no runtime facts. */
	readonly transition: CommittedTransitionSchema.Type | null;
}

/** Mutates the serialized runtime and returns the exact optional transition from the same lock. */
export const modifyRuntimeWithTransitionFx = Effect.fn("modifyRuntimeWithTransitionFx")(function* <
	Result,
	Error,
	Requirements,
>(
	updateFx: modifyRuntimeWithTransitionFx.Update<Result, Error, Requirements>,
	{
		navigationHistory = "transaction",
		simulationElapsedMs,
	}: {
		readonly navigationHistory?: "transaction" | "settled";
		readonly simulationElapsedMs?: number;
	} = {},
) {
	const store = yield* RuntimeStoreFx;

	const modification = yield* store.modifyEffectFx((transition) =>
		Effect.gen(function* () {
			const [result, candidate, facts = []] = yield* updateFx(transition.runtime).pipe(
				Effect.provideService(RuntimeFx, {
					read: Effect.succeed(transition.runtime),
				}),
			);
			// Replay has already settled each fixed step under this same lock.
			const nextRuntime =
				navigationHistory === "settled"
					? candidate
					: settleRuntimeNavigationFn({
							previousRuntime: transition.runtime,
							runtime: candidate,
						});
			if (nextRuntime !== transition.runtime)
				yield* assertRuntimeFx({
					runtime: nextRuntime,
					previousRuntime: transition.runtime,
				});
			const index =
				facts.length === 0
					? undefined
					: Option.getOrUndefined(yield* Effect.serviceOption(RuntimeItemIndexFx));
			const events = projectCommittedEngineFactsFn({
				previousRuntime: transition.runtime,
				runtime: nextRuntime,
				facts,
				previousSlots: index?.readPreparedSlotsFn(transition.runtime.items),
				finalSlots: index?.readPreparedSlotsFn(nextRuntime.items),
			});
			const random = yield* GameRandomFx;
			const hasDrawn = yield* random.hasDrawn;
			const changed = nextRuntime !== transition.runtime || events.length > 0 || hasDrawn;
			const nextTransition = changed
				? {
						sequence: transition.sequence + 1,
						previousRuntime: transition.runtime,
						runtime: nextRuntime,
						random: hasDrawn ? yield* random.readState : transition.random,
						events,
						...(simulationElapsedMs === undefined
							? {}
							: {
									simulationElapsedMs,
								}),
					}
				: transition;

			return [
				{
					result,
					transition: changed ? nextTransition : null,
				},
				nextTransition,
			] as const;
		}),
	);
	return modification satisfies RuntimeModification<Result>;
});
