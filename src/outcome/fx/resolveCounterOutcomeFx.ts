import { GameConfigFx } from "~/game-config/context/GameConfigFx";
import { Effect } from "effect";
import type { CounterOutcomeSchema } from "~/outcome/schema/CounterOutcomeSchema";
import type { ResolvedOutcome } from "~/outcome/type/ResolvedOutcome";
import { resolveCounterSelfFx } from "~/counter/fx/resolveCounterSelfFx";
import { CounterEvaluationError } from "~/counter/error/CounterEvaluationError";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";

/** Freeze Self identity and namespace, not a future value; ordered application owns accumulation. */
export const resolveCounterOutcomeFx = Effect.fnUntraced(function* ({
	outcome,
	...context
}: Omit<resolveCounterSelfFx.Props, "runtime"> & {
	readonly outcome: CounterOutcomeSchema.Type;
}) {
	const runtime = yield* readRuntimeFx();
	const item = yield* resolveCounterSelfFx({
		...context,
		runtime,
	});
	const config = yield* GameConfigFx;
	if (!config.counters.some(({ uid }) => uid === outcome.counterUid))
		return yield* new CounterEvaluationError({
			itemId: item.id,
			counterUid: outcome.counterUid,
			reason: "missing-counter",
		});
	return {
		type: "counter",
		counterUid: outcome.counterUid,
		delta: outcome.delta,
		itemId: item.id,
		itemUid: item.item.uid,
	} satisfies ResolvedOutcome.Counter;
});
