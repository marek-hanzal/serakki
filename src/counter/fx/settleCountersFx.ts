import { Effect } from "effect";
import { CounterEvaluationError } from "~/counter/error/CounterEvaluationError";
import { clampCounterFn } from "~/counter/fn/clampCounterFn";
import { resolveCounterBoundsFn } from "~/counter/fn/resolveCounterBoundsFn";
import type { CounterStateSchema } from "~/counter/schema/CounterStateSchema";
import { evaluateInfluenceFx } from "~/influence/fx/evaluateInfluenceFx";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import { RuntimeFx } from "~/game-runtime/context/RuntimeFx";
import { readItemPhysicalContextFx } from "~/item-location/fx/readItemPhysicalContextFx";
import { reviseRuntimeItemFx } from "~/game-runtime/fx/reviseRuntimeItemFx";
import type { EngineFact } from "~/game-event/type/EngineFact";

/** All limit decisions read one post-step snapshot. Applying them never re-enters evaluation. */
export const settleCountersFx = Effect.fn("settleCountersFx")(function* (
	runtime: RuntimeSchema.Type,
) {
	const replacements = new Map<
		string,
		{
			readonly states: Record<string, CounterStateSchema.Type>;
			readonly facts: readonly EngineFact[];
		}
	>();
	for (const item of runtime.items) {
		const counters = item.item.counters ?? [];
		if (counters.length === 0 || item.location.scope === "stack") continue;
		const states = new Map(Object.entries(item.counters ?? {}));
		const facts: EngineFact[] = [];
		const evaluated = new Map<string, evaluateInfluenceFx.Result>();
		const influenceUids = new Set(counters.flatMap((counter) => counter.influences ?? []));
		const physical =
			influenceUids.size === 0
				? undefined
				: yield* readItemPhysicalContextFx({
						item,
						runtime,
					});
		for (const influenceUid of influenceUids) {
			evaluated.set(
				influenceUid,
				yield* evaluateInfluenceFx({
					influenceUid,
					definitions: item.item,
					subjectItemId: item.id,
					origin: physical?.origin,
				}).pipe(
					Effect.provideService(RuntimeFx, {
						read: Effect.succeed(runtime),
					}),
				),
			);
		}
		for (const counter of counters) {
			const previous = item.counters?.[counter.uid];
			if (previous === undefined)
				return yield* new CounterEvaluationError({
					itemId: item.id,
					counterUid: counter.uid,
					reason: "missing-counter",
				});
			const influences = (counter.influences ?? []).flatMap((uid) => {
				const value = evaluated.get(uid);
				return value === undefined
					? []
					: [
							value,
						];
			});
			const bounds = resolveCounterBoundsFn(counter, influences);
			if (bounds === undefined)
				return yield* new CounterEvaluationError({
					itemId: item.id,
					counterUid: counter.uid,
					reason: "invalid-bounds",
				});
			const state = {
				...bounds,
				value: clampCounterFn(previous.value, bounds),
			};
			if (
				state.value === previous.value &&
				state.min === previous.min &&
				state.max === previous.max
			)
				continue;
			states.set(counter.uid, state);
			facts.push({
				type: "counter:changed",
				itemId: item.id,
				itemUid: item.item.uid,
				counterUid: counter.uid,
				previous,
				state,
			});
		}
		if (facts.length > 0)
			replacements.set(item.id, {
				states: Object.fromEntries(states),
				facts,
			});
	}
	if (replacements.size === 0)
		return {
			runtime,
			facts: [],
		};
	const facts: EngineFact[] = [];
	const items = yield* Effect.forEach(runtime.items, (item) =>
		Effect.gen(function* () {
			const changed = replacements.get(item.id);
			if (changed === undefined) return item;
			facts.push(...changed.facts);
			return yield* reviseRuntimeItemFx({
				item: {
					...item,
					counters: changed.states,
				},
			});
		}),
	);
	return {
		runtime: {
			...runtime,
			items,
		},
		facts,
	};
});
