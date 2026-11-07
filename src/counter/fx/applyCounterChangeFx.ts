import { Effect, Option } from "effect";
import { RuntimeItemIndexFx } from "~/game-runtime/context/RuntimeItemIndexFx";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import { reviseRuntimeItemFx } from "~/game-runtime/fx/reviseRuntimeItemFx";
import { CounterEvaluationError } from "~/counter/error/CounterEvaluationError";
import { clampCounterFn } from "~/counter/fn/clampCounterFn";
import type { EngineFact } from "~/game-event/type/EngineFact";
import type { ResolvedOutcome } from "~/outcome/type/ResolvedOutcome";

/** Ordered mutations read live Self values; a retired identity never substitutes its successor. */
export const applyCounterChangeFx = Effect.fnUntraced(function* ({
	outcome,
	runtime,
}: {
	readonly outcome: ResolvedOutcome.Counter;
	readonly runtime: RuntimeSchema.Type;
}) {
	const runtimeItemIndex = Option.getOrUndefined(yield* Effect.serviceOption(RuntimeItemIndexFx));
	const index =
		runtimeItemIndex?.findSlotFn(runtime.items, outcome.itemId, outcome.itemUid) ??
		runtime.items.findIndex(
			(item) => item.id === outcome.itemId && item.item.uid === outcome.itemUid,
		);
	const item = runtime.items[index];
	if (item === undefined)
		return {
			runtime,
			facts: [],
		};
	const previous = item.counters?.[outcome.counterUid];
	const definition = item.item.counters?.find(({ uid }) => uid === outcome.counterUid);
	if (
		!Object.hasOwn(item.counters ?? {}, outcome.counterUid) ||
		previous === undefined ||
		definition === undefined
	)
		return yield* new CounterEvaluationError({
			itemId: item.id,
			counterUid: outcome.counterUid,
			reason: "missing-counter",
		});
	const value = clampCounterFn(
		(Math.round(previous.value * 100) + Math.round(outcome.delta * 100)) / 100,
		definition,
	);
	if (value === previous.value)
		return {
			runtime,
			facts: [],
		};
	const state = {
		...previous,
		value,
	};
	const items = runtime.items.slice();
	items[index] = yield* reviseRuntimeItemFx({
		item: {
			...item,
			counters: {
				...item.counters,
				[outcome.counterUid]: state,
			},
		},
	});
	runtimeItemIndex?.shareTopologyFn(runtime.items, items);
	return {
		runtime: {
			...runtime,
			items,
		},
		facts: [
			{
				type: "counter:changed",
				itemId: item.id,
				itemUid: item.item.uid,
				counterUid: outcome.counterUid,
				previous,
				state,
			} satisfies EngineFact,
		],
	};
});
