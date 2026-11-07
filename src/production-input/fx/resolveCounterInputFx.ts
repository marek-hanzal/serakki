import { Effect } from "effect";
import { CounterEvaluationError } from "~/counter/error/CounterEvaluationError";
import { resolveCounterSelfFx } from "~/counter/fx/resolveCounterSelfFx";
import type { CounterInputSchema } from "~/production-input/schema/CounterInputSchema";
import type { InputRun } from "~/production-input/type/InputRun";

export namespace resolveCounterInputFx {
	export interface Props extends Omit<resolveCounterSelfFx.Props, "contextRuntime"> {
		readonly input: CounterInputSchema.Type;
		/** Hundredths already promised by earlier Self inputs in this one plan. */
		readonly spent: ReadonlyMap<string, number>;
	}
}

/** The exact Self must cover the complete cost above its fixed minimum. */
export const resolveCounterInputFx = Effect.fnUntraced(function* ({
	input,
	spent,
	...context
}: resolveCounterInputFx.Props) {
	const item = yield* resolveCounterSelfFx(context);
	const state = item.counters?.[input.counterUid];
	const definition = item.item.counters?.find(({ uid }) => uid === input.counterUid);
	if (state === undefined || definition === undefined)
		return yield* new CounterEvaluationError({
			itemId: item.id,
			counterUid: input.counterUid,
			reason: "missing-counter",
		});
	const remaining =
		Math.round(state.value * 100) -
		Math.round((definition.min ?? -1_000_000) * 100) -
		(spent.get(input.counterUid) ?? 0);
	const plan =
		remaining < Math.round(input.cost * 100)
			? undefined
			: {
					type: "counter" as const,
					itemId: item.id,
					itemUid: item.item.uid,
					counterUid: input.counterUid,
					cost: input.cost,
				};
	return {
		resolution: {
			type: "counter",
			counterUid: input.counterUid,
			cost: input.cost,
			available: Math.max(0, remaining / 100),
			ready: plan !== undefined,
		},
		plan,
	} satisfies InputRun.Resolution;
});
