import { LineSelectionUnlocksFx } from "~/production-line/context/LineSelectionUnlocksFx";
import { withLineSelectionUnlocksFx } from "~/production-line/fx/withLineSelectionUnlocksFx";
import { Effect, Random } from "effect";
import { RuntimeFx } from "~/game-runtime/context/RuntimeFx";
import type { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import type { RuntimeFactResult } from "~/game-runtime/type/RuntimeFactResult";
import { selectItemLineFx } from "~/item-definition/fx/selectItemLineFx";
import { resolveOutcomeTableFx } from "~/outcome/fx/resolveOutcomeTableFx";
import { applyOutcomeTableFx } from "~/outcome/fx/applyOutcomeTableFx";
import { applyImmediateLineInputsFx } from "~/production-input/fx/applyImmediateLineInputsFx";
import type { BoardLocationSchema } from "~/item-location/schema/BoardLocationSchema";

/** One readiness pass settles inputs and Outcomes atomically; rejection retains observed unlocks. */
export const attemptItemTimerLineFx = Effect.fnUntraced(function* ({
	item,
	type,
	origin,
	runtime,
	randomSeed,
}: {
	readonly item: RuntimeItemSchema.Type;
	readonly type: "interval" | "lifetime";
	readonly origin: BoardLocationSchema.Type;
	readonly runtime: RuntimeSchema.Type;
	readonly randomSeed: string;
}) {
	const unlocks = yield* LineSelectionUnlocksFx;
	const rejectedFx = unlocks.reapplyFx(runtime).pipe(
		Effect.map(
			(runtime) =>
				({
					runtime,
					facts: [],
				}) satisfies RuntimeFactResult,
		),
	);
	const selected = yield* selectItemLineFx({
		item,
		type,
		origin,
		runtime,
		randomSeed,
	});
	if (selected.line === undefined) return yield* rejectedFx;
	const { line, pool, input, executionUid } = selected;
	return yield* Effect.gen(function* () {
		const outcome =
			line.outcome === undefined
				? undefined
				: yield* resolveOutcomeTableFx({
						definitions: item.item,
						ownerItemId: item.id,
						subject: item,
						origin,
						contextRuntime: selected.runtime,
						outcome: line.outcome,
						selection:
							selected.unlockEvaluation === undefined
								? {
										pool,
										lineUid: line.uid,
									}
								: {
										pool,
										lineUid: line.uid,
										unlockEvaluation: selected.unlockEvaluation,
									},
					});
		const paid = yield* applyImmediateLineInputsFx({
			lines: [
				{
					input,
					executionUid,
					ownerItemId: item.id,
				},
			],
			runtime: selected.runtime,
		});
		if (outcome === undefined) return paid;
		const applied = yield* applyOutcomeTableFx({
			outcome,
			runtime: paid.runtime,
		});
		if (applied.type === "block") return yield* rejectedFx;
		return {
			runtime: applied.runtime,
			facts: [
				...paid.facts,
				...(applied.effects.length === 0
					? []
					: [
							{
								type: "outcome:applied" as const,
								originItemId: item.id,
								effects: applied.effects,
							},
						]),
			],
		} satisfies RuntimeFactResult;
	}).pipe(
		Effect.provideService(RuntimeFx, {
			read: Effect.succeed(selected.runtime),
		}),
		Random.withSeed(
			JSON.stringify([
				"timer-outcome",
				randomSeed,
			]),
		),
		Effect.catchTags({
			InputRunPlanInvalidError: () => rejectedFx,
			JobOwnerBusyError: () => rejectedFx,
		}),
	);
}, withLineSelectionUnlocksFx);
