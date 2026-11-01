import { Effect } from "effect";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import { reviseRuntimeItemFx } from "~/game-runtime/fx/reviseRuntimeItemFx";
import type { RuntimeEventResult } from "~/game-runtime/type/RuntimeEventResult";
import { InputRunPlanInvalidError } from "~/production-input/error/InputRunPlanInvalidError";
import type { InputRun } from "~/production-input/type/InputRun";

/** Exact payment is strict; unlike a saturating Outcome, it cannot skip or partially pay a cost. */
export const applyCounterInputPlanFx = Effect.fn("applyCounterInputPlanFx")(function* ({
	plan,
	ownerItemId,
	executionUid,
	inputIndex,
	runtime,
}: {
	readonly plan: InputRun.CounterPlan;
	readonly ownerItemId?: string;
	readonly executionUid: string;
	readonly inputIndex: number;
	readonly runtime: RuntimeSchema.Type;
}) {
	const item = runtime.items.find((item) => item.id === plan.itemId);
	const previous = item?.counters?.[plan.counterUid];
	const value =
		previous === undefined
			? undefined
			: (Math.round(previous.value * 100) - Math.round(plan.cost * 100)) / 100;
	if (
		item === undefined ||
		item.item.uid !== plan.itemUid ||
		previous === undefined ||
		value === undefined ||
		value < (previous.min ?? -1_000_000)
	)
		return yield* new InputRunPlanInvalidError({
			ownerItemId,
			executionUid,
			inputIndex,
			itemId: plan.itemId,
		});
	const state = {
		...previous,
		value,
	};
	const updated = yield* reviseRuntimeItemFx({
		item: {
			...item,
			counters: {
				...item.counters,
				[plan.counterUid]: state,
			},
		},
	});
	return {
		runtime: {
			...runtime,
			items: runtime.items.map((item) => (item.id === updated.id ? updated : item)),
		},
		events: [
			{
				type: "counter:changed",
				itemId: item.id,
				itemUid: item.item.uid,
				counterUid: plan.counterUid,
				previous,
				state,
			},
		],
	} satisfies RuntimeEventResult;
});
