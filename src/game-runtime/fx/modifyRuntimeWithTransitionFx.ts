import { settleRuntimeNavigationFn } from "~/game-runtime/fn/settleRuntimeNavigationFn";
import { Effect } from "effect";

import { projectCommittedEngineFactsFn } from "~/game-event/fn/projectCommittedEngineFactsFn";
import type { EngineFact } from "~/game-event/type/EngineFact";
import { assertRuntimeFx } from "~/game-runtime/fx/assertRuntimeFx";
import { RuntimeFx } from "~/game-runtime/context/RuntimeFx";
import type { CommittedTransitionSchema } from "~/game-runtime/schema/CommittedTransitionSchema";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import { RuntimeStoreFx } from "~/game-runtime/context/RuntimeStoreFx";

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

	return yield* store.modifyEffectFx((transition) =>
		updateFx(transition.runtime).pipe(
			Effect.provideService(RuntimeFx, {
				read: Effect.succeed(transition.runtime),
			}),
			Effect.map(
				([result, nextRuntime, facts]) =>
					[
						result,
						// Replay has already settled each fixed step under this same lock.
						// Outer publication must not overwrite that last step's history.
						navigationHistory === "settled"
							? nextRuntime
							: settleRuntimeNavigationFn({
									previousRuntime: transition.runtime,
									runtime: nextRuntime,
								}),
						facts,
					] as const,
			),
			Effect.tap(([, nextRuntime]) => {
				if (nextRuntime === transition.runtime) return Effect.void;
				return assertRuntimeFx({
					runtime: nextRuntime,
				});
			}),
			Effect.map(([result, nextRuntime, facts = []]) => {
				const events = projectCommittedEngineFactsFn({
					previousRuntime: transition.runtime,
					runtime: nextRuntime,
					facts,
				});
				const changed = nextRuntime !== transition.runtime || events.length > 0;
				const nextTransition = changed
					? {
							sequence: transition.sequence + 1,
							previousRuntime: transition.runtime,
							runtime: nextRuntime,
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
					} satisfies RuntimeModification<Result>,
					nextTransition,
				] as const;
			}),
		),
	);
});
