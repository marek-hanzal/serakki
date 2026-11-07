import { Effect } from "effect";
import { CounterEvaluationError } from "~/counter/error/CounterEvaluationError";
import { resolveCounterTargetsFx } from "~/counter/fx/resolveCounterTargetsFx";
import type { CounterInputSchema } from "~/production-input/schema/CounterInputSchema";
import type { InputRun } from "~/production-input/type/InputRun";

export namespace resolveCounterInputFx {
	export interface Props
		extends Omit<resolveCounterTargetsFx.Props, "target" | "contextRuntime"> {
		readonly input: CounterInputSchema.Type;
		/** Hundredths already promised by earlier inputs in this one plan, never persisted. */
		readonly spent: ReadonlyMap<string, number>;
	}
}

/** One stable eligible payer must cover the whole cost above its definition's fixed minimum. */
export const resolveCounterInputFx = Effect.fnUntraced(function* ({
	input,
	spent,
	...context
}: resolveCounterInputFx.Props) {
	const targets = yield* resolveCounterTargetsFx({
		...context,
		target: input.target,
	});
	const cost = Math.round(input.cost * 100);
	let available = 0;
	let plan: InputRun.CounterPlan | undefined;
	for (const item of targets.toSorted((left, right) => left.id.localeCompare(right.id))) {
		const state = item.counters?.[input.counterUid];
		const definition = item.item.counters?.find(({ uid }) => uid === input.counterUid);
		if (state === undefined || definition === undefined)
			return yield* new CounterEvaluationError({
				itemId: item.id,
				counterUid: input.counterUid,
				reason: "missing-counter",
			});
		const key = JSON.stringify([
			item.id,
			item.item.uid,
			input.counterUid,
		]);
		const remaining =
			Math.round(state.value * 100) -
			Math.round((definition.min ?? -1_000_000) * 100) -
			(spent.get(key) ?? 0);
		available = Math.max(available, remaining / 100);
		if (plan === undefined && remaining >= cost)
			plan = {
				type: "counter",
				itemId: item.id,
				itemUid: item.item.uid,
				counterUid: input.counterUid,
				cost: input.cost,
			};
	}
	return {
		resolution: {
			type: "counter",
			counterUid: input.counterUid,
			cost: input.cost,
			available,
			ready: plan !== undefined,
			payer:
				plan === undefined
					? undefined
					: {
							itemId: plan.itemId,
							itemUid: plan.itemUid,
						},
		},
		plan,
	} satisfies InputRun.Resolution;
});
