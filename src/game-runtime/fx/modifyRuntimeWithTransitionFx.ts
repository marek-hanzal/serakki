import { settleRuntimeNavigationFn } from "~/game-runtime/fn/settleRuntimeNavigationFn";
import { Effect, Result } from "effect";

import { projectCommittedEngineFactsFn } from "~/game-event/fn/projectCommittedEngineFactsFn";
import type { EngineFact } from "~/game-event/type/EngineFact";
import { assertRuntimeFx } from "~/game-runtime/fx/assertRuntimeFx";
import { RuntimeFx } from "~/game-runtime/context/RuntimeFx";
import type { CommittedTransitionSchema } from "~/game-runtime/schema/CommittedTransitionSchema";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import { RuntimeStoreFx } from "~/game-runtime/context/RuntimeStoreFx";
import { LineSelectionUnlocksFx } from "~/production-line/context/LineSelectionUnlocksFx";
import { withLineSelectionUnlocksFx } from "~/production-line/fx/withLineSelectionUnlocksFx";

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
		onRejection = "publish-observed-unlocks",
		simulationElapsedMs,
	}: {
		readonly navigationHistory?: "transaction" | "settled";
		readonly onRejection?: "publish-observed-unlocks" | "rollback";
		readonly simulationElapsedMs?: number;
	} = {},
) {
	const store = yield* RuntimeStoreFx;
	const unlocks = yield* LineSelectionUnlocksFx;

	const modification = yield* store.modifyEffectFx((transition) =>
		Effect.gen(function* () {
			const attempted = yield* updateFx(transition.runtime).pipe(
				Effect.provideService(RuntimeFx, {
					read: Effect.succeed(transition.runtime),
				}),
				Effect.result,
			);
			if (onRejection === "rollback" && Result.isFailure(attempted))
				return yield* Effect.fail(attempted.failure);
			// An ordinary command rejection can publish only its observed unlocks.
			const unlocked = yield* unlocks.reapplyFx(
				Result.isSuccess(attempted) ? attempted.success[1] : transition.runtime,
			);
			// Replay has already settled each fixed step under this same lock.
			const nextRuntime =
				navigationHistory === "settled"
					? unlocked
					: settleRuntimeNavigationFn({
							previousRuntime: transition.runtime,
							runtime: unlocked,
						});
			if (nextRuntime !== transition.runtime)
				yield* assertRuntimeFx({
					runtime: nextRuntime,
					previousRuntime: transition.runtime,
				});
			const facts = Result.isSuccess(attempted) ? (attempted.success[2] ?? []) : [];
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
						...(simulationElapsedMs === undefined || Result.isFailure(attempted)
							? {}
							: {
									simulationElapsedMs,
								}),
					}
				: transition;

			return [
				{
					result: Result.map(attempted, ([result]) => result),
					transition: changed ? nextTransition : null,
				},
				nextTransition,
			] as const;
		}),
	);
	// Preserve the command's original error after publishing only its observed unlocks.
	return {
		result: yield* Effect.fromResult(modification.result),
		transition: modification.transition,
	} satisfies RuntimeModification<Result>;
}, withLineSelectionUnlocksFx);
