import { Effect } from "effect";
import type { OutcomeSchema } from "~/outcome/schema/OutcomeSchema";
import type { ResolvedOutcome } from "~/outcome/type/ResolvedOutcome";
import { resolveCounterTargetsFx } from "~/counter/fx/resolveCounterTargetsFx";
import { CounterEvaluationError } from "~/counter/error/CounterEvaluationError";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";

/** Freeze identity and namespace, not a future value; ordered application owns accumulation. */
export const resolveCounterOutcomeFx = Effect.fnUntraced(function* ({
	outcome,
	...context
}: Omit<resolveCounterTargetsFx.Props, "target" | "runtime"> & {
	readonly outcome: Extract<
		OutcomeSchema.Type,
		{
			type: "counter";
		}
	>;
}) {
	const runtime = yield* readRuntimeFx();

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
		delta: outcome.delta,
		targets: items.map((item) => ({
			itemId: item.id,
			itemUid: item.item.uid,
		})),
	} satisfies ResolvedOutcome.Counter;
});
