import { Effect } from "effect";
import type { OutcomeSchema } from "~/outcome/schema/OutcomeSchema";
import { readOutcomeConditionsFn } from "~/outcome/fn/readOutcomeConditionsFn";
import type { ResolvedOutcome } from "~/outcome/type/ResolvedOutcome";
import { resolveCounterTargetsFx } from "~/counter/fx/resolveCounterTargetsFx";
import { CounterEvaluationError } from "~/counter/error/CounterEvaluationError";
import { evaluateConditionGateFx } from "~/condition/fx/evaluateConditionGateFx";
import type { evaluateConditionFx } from "~/condition/fx/evaluateConditionFx";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";

/** Freeze identity and namespace, not a future value; ordered application owns accumulation. */
export const resolveCounterOutcomeFx = Effect.fnUntraced(function* ({
	outcome,
	definitions,
	...context
}: Omit<resolveCounterTargetsFx.Props, "target" | "runtime"> & {
	readonly outcome: Extract<
		OutcomeSchema.Type,
		{
			type: "counter";
		}
	>;
	readonly definitions: evaluateConditionFx.Props["definitions"];
}) {
	const runtime = yield* readRuntimeFx();
	const conditions = readOutcomeConditionsFn(outcome);
	if (
		conditions !== undefined &&
		!(yield* evaluateConditionGateFx({
			...context,
			runtime,
			definitions,
			allow: conditions.enable,
			veto: conditions.disable,
		})).active
	)
		return undefined;
	const items = yield* resolveCounterTargetsFx({
		...context,
		runtime,
		target: outcome.target,
	});
	for (const item of items) {
		if (
			!Object.hasOwn(item.counters ?? {}, outcome.counterUid) ||
			!item.item.counters?.some((counter) => counter.uid === outcome.counterUid)
		)
			return yield* new CounterEvaluationError({
				itemId: item.id,
				counterUid: outcome.counterUid,
				reason: "missing-counter",
			});
	}
	return {
		type: "counter",
		counterUid: outcome.counterUid,
		delta: outcome.operation === "subtract" ? -outcome.amount : outcome.amount,
		targets: items.map((item) => ({
			itemId: item.id,
			itemUid: item.item.uid,
		})),
	} satisfies ResolvedOutcome.Counter;
});
