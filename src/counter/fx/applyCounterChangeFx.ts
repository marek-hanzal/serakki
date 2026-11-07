import { Effect, Option } from "effect";
import { RuntimeItemIndexFx } from "~/game-runtime/context/RuntimeItemIndexFx";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import type { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";
import { reviseRuntimeItemFx } from "~/game-runtime/fx/reviseRuntimeItemFx";
import { CounterEvaluationError } from "~/counter/error/CounterEvaluationError";
import { clampCounterFn } from "~/counter/fn/clampCounterFn";
import type { EngineFact } from "~/game-event/type/EngineFact";
import type { ResolvedOutcome } from "~/outcome/type/ResolvedOutcome";

/** Each ordered mutation reads the live draft. Retired or replaced targets are a no-op. */
export const applyCounterChangeFx = Effect.fnUntraced(function* ({
	outcome,
	runtime,
}: {
	readonly outcome: ResolvedOutcome.Counter;
	readonly runtime: RuntimeSchema.Type;
}) {
	const runtimeItemIndex = Option.getOrUndefined(yield* Effect.serviceOption(RuntimeItemIndexFx));
	const single = outcome.targets.length === 1 ? outcome.targets[0] : undefined;
	const selected =
		single === undefined
			? new Map(
					outcome.targets.map((target) => [
						target.itemId,
						target.itemUid,
					]),
				)
			: undefined;
	const facts: EngineFact[] = [];
	let items: RuntimeItemSchema.Type[] | undefined;
	// Preserve Runtime order for failures and facts; copy the array only when a
	// value changes instead of rebuilding every untouched entry for each Outcome.
	const firstIndex =
		single === undefined || runtimeItemIndex === undefined
			? 0
			: runtimeItemIndex.findSlotFn(runtime.items, single.itemId, single.itemUid);
	for (
		let index = firstIndex < 0 ? runtime.items.length : firstIndex;
		index < runtime.items.length;
		index++
	) {
		const item = runtime.items[index];
		// Exact Self is the common case; avoid a hashed lookup for every world Item.
		if (
			single === undefined
				? selected?.get(item.id) !== item.item.uid
				: item.id !== single.itemId || item.item.uid !== single.itemUid
		)
			continue;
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
		if (value === previous.value) {
			if (single !== undefined) break;
			continue;
		}
		const state = {
			...previous,
			value,
		};
		facts.push({
			type: "counter:changed",
			itemId: item.id,
			itemUid: item.item.uid,
			counterUid: outcome.counterUid,
			previous,
			state,
		});
		items ??= runtime.items.slice();
		items[index] = yield* reviseRuntimeItemFx({
			item: {
				...item,
				counters: {
					...item.counters,
					[outcome.counterUid]: state,
				},
			},
		});
		// Live Runtime IDs are unique; an exact target cannot recur later.
		if (single !== undefined) break;
	}
	if (items !== undefined) runtimeItemIndex?.shareTopologyFn(runtime.items, items);
	return {
		runtime:
			items === undefined
				? runtime
				: {
						...runtime,
						items,
					},
		facts,
	};
});
