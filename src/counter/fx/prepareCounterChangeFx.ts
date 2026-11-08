import { assertItemAvailableFx } from "~/game-runtime/fx/assertItemAvailableFx";
import { Effect } from "effect";
import { CounterEvaluationError } from "~/counter/error/CounterEvaluationError";
import { clampCounterFn } from "~/counter/fn/clampCounterFn";
import type { EngineFact } from "~/game-event/type/EngineFact";
import { reviseRuntimeItemFx } from "~/game-runtime/fx/reviseRuntimeItemFx";
import type { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";
import type { CounterOutcomeSchema } from "~/outcome/schema/CounterOutcomeSchema";

/** Prepares one exact live Self value; the caller owns its immutable array publication. */
export const prepareCounterChangeFx = Effect.fnUntraced(function* ({
	item,
	outcome,
}: {
	readonly item: RuntimeItemSchema.Type;
	readonly outcome: CounterOutcomeSchema.Type;
}) {
	yield* assertItemAvailableFx(item);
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
			item,
			facts: [],
		};
	const state = {
		...previous,
		value,
	};
	return {
		item: yield* reviseRuntimeItemFx({
			item: {
				...item,
				counters: {
					...item.counters,
					[outcome.counterUid]: state,
				},
			},
		}),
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
