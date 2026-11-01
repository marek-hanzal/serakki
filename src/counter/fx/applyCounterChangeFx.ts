import { Effect } from "effect";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import type { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";
import { reviseRuntimeItemFx } from "~/game-runtime/fx/reviseRuntimeItemFx";
import { CounterEvaluationError } from "~/counter/error/CounterEvaluationError";
import { clampCounterFn } from "~/counter/fn/clampCounterFn";
import type { EngineFact } from "~/game-event/type/EngineFact";
import type { ResolvedOutcome } from "~/outcome/type/ResolvedOutcome";

/** Each ordered mutation reads the live draft. Retired or replaced targets are a no-op. */
export const applyCounterChangeFx = Effect.fn("applyCounterChangeFx")(function* ({
	outcome,
	runtime,
}: {
	readonly outcome: ResolvedOutcome.Counter;
	readonly runtime: RuntimeSchema.Type;
}) {
	const selected = new Map(
		outcome.targets.map((target) => [
			target.itemId,
			target.itemUid,
		]),
	);
	const facts: EngineFact[] = [];
	const items: RuntimeItemSchema.Type[] = [];
	// A Counter change often targets one Item; do not allocate an Effect for every untouched Item.
	for (const item of runtime.items) {
		if (selected.get(item.id) !== item.item.uid) {
			items.push(item);
			continue;
		}
		const previous = item.counters?.[outcome.counterUid];
		if (!Object.hasOwn(item.counters ?? {}, outcome.counterUid) || previous === undefined)
			return yield* new CounterEvaluationError({
				itemId: item.id,
				counterUid: outcome.counterUid,
				reason: "missing-counter",
			});
		const value = clampCounterFn(
			(Math.round(previous.value * 100) + Math.round(outcome.delta * 100)) / 100,
			previous,
		);
		if (value === previous.value) {
			items.push(item);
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
		items.push(
			yield* reviseRuntimeItemFx({
				item: {
					...item,
					counters: {
						...item.counters,
						[outcome.counterUid]: state,
					},
				},
			}),
		);
	}
	return {
		runtime:
			facts.length === 0
				? runtime
				: {
						...runtime,
						items,
					},
		facts,
	};
});
