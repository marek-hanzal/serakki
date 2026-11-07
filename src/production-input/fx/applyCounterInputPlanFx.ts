import { Effect, Option } from "effect";
import { RuntimeItemIndexFx } from "~/game-runtime/context/RuntimeItemIndexFx";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import { reviseRuntimeItemFx } from "~/game-runtime/fx/reviseRuntimeItemFx";
import type { RuntimeEventResult } from "~/game-runtime/type/RuntimeEventResult";
import { InputRunPlanInvalidError } from "~/production-input/error/InputRunPlanInvalidError";
import type { InputRun } from "~/production-input/type/InputRun";

/** Exact payment is strict; unlike a saturating Outcome, it cannot skip or partially pay a cost. */
export const applyCounterInputPlanFx = Effect.fnUntraced(function* ({
	plan,
	ownerItemId,
	productionUid,
	inputIndex,
	runtime,
}: {
	readonly plan: InputRun.CounterPlan;
	readonly ownerItemId?: string;
	readonly productionUid: string;
	readonly inputIndex: number;
	readonly runtime: RuntimeSchema.Type;
}) {
	const runtimeItemIndex = Option.getOrUndefined(yield* Effect.serviceOption(RuntimeItemIndexFx));
	const itemIndex =
		runtimeItemIndex?.findSlotFn(runtime.items, plan.itemId) ??
		runtime.items.findIndex((item) => item.id === plan.itemId);
	const item = runtime.items[itemIndex];
	const previous = item?.counters?.[plan.counterUid];
	const definition = item?.item.counters?.find(({ uid }) => uid === plan.counterUid);
	const value =
		previous === undefined
			? undefined
			: (Math.round(previous.value * 100) - Math.round(plan.cost * 100)) / 100;
	if (
		// biome-ignore lint/plugin/review-long-condition: The same stale-plan failure covers a missing or replaced Item, missing Counter and a debit below its current bound.
		item === undefined ||
		item.item.uid !== plan.itemUid ||
		previous === undefined ||
		definition === undefined ||
		value === undefined ||
		value < (definition.min ?? -1_000_000)
	)
		return yield* new InputRunPlanInvalidError({
			ownerItemId,
			productionUid,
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
	// The exact live ID owns one slot; retain every other Item reference.
	const items = runtime.items.slice();
	items[itemIndex] = updated;
	runtimeItemIndex?.shareTopologyFn(runtime.items, items);
	return {
		runtime: {
			...runtime,
			items,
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
