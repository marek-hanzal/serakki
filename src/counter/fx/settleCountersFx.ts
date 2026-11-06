import { Effect, Option } from "effect";
import { RuntimeItemIndexFx } from "~/game-runtime/context/RuntimeItemIndexFx";
import { CounterEvaluationError } from "~/counter/error/CounterEvaluationError";
import { clampCounterFn } from "~/counter/fn/clampCounterFn";
import { CounterBoundsSchema } from "~/counter/schema/CounterBoundsSchema";
import type { CounterStateSchema } from "~/counter/schema/CounterStateSchema";
import { resolveModValueFx } from "~/influence/fx/resolveModValueFx";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import { RuntimeFx } from "~/game-runtime/context/RuntimeFx";
import { readItemPhysicalContextFx } from "~/item-location/fx/readItemPhysicalContextFx";
import { reviseRuntimeItemFx } from "~/game-runtime/fx/reviseRuntimeItemFx";
import type { EngineFact } from "~/game-event/type/EngineFact";
import { ItemQueryCandidatesFx } from "~/item-query/context/ItemQueryCandidatesFx";
import { createItemQueryCandidatesFx } from "~/item-query/fx/createItemQueryCandidatesFx";
import { ItemPhysicalContextFx } from "~/item-location/context/ItemPhysicalContextFx";
import { createItemPhysicalContextReaderFx } from "~/item-location/fx/createItemPhysicalContextReaderFx";
import { LightingSourcesFx } from "~/lighting/context/LightingSourcesFx";
import { createLightingSourcesFx } from "~/lighting/fx/createLightingSourcesFx";
import { readRuntimeSpaceItemsFx } from "~/game-runtime/fx/readRuntimeSpaceItemsFx";

/** All limit decisions read one post-step snapshot. Applying them never re-enters evaluation. */
const settleSnapshotCountersFx = Effect.fnUntraced(function* (
	runtime: RuntimeSchema.Type,
	spaces?: ReadonlySet<string>,
) {
	const replacements = new Map<
		string,
		{
			readonly states: Record<string, CounterStateSchema.Type>;
			readonly facts: readonly EngineFact[];
		}
	>();
	for (const item of yield* readRuntimeSpaceItemsFx(runtime, spaces)) {
		const counters = item.item.counters ?? [];
		if (counters.length === 0) continue;
		const states = new Map(Object.entries(item.counters ?? {}));
		const facts: EngineFact[] = [];
		const physical = counters.every(
			(counter) => !counter.min?.influences?.length && !counter.max?.influences?.length,
		)
			? undefined
			: yield* readItemPhysicalContextFx({
					item,
					runtime,
				});
		const context = {
			definitions: item.item,
			subjectItemId: item.id,
			subject: item,
			origin: physical?.origin,
			unitsPerValue: 100,
		};
		for (const counter of counters) {
			const previous = item.counters?.[counter.uid];
			if (previous === undefined)
				return yield* new CounterEvaluationError({
					itemId: item.id,
					counterUid: counter.uid,
					reason: "missing-counter",
				});
			const min = counter.min?.influences?.length
				? yield* resolveModValueFx({
						...context,
						value: counter.min,
					})
				: counter.min?.base;
			const max = counter.max?.influences?.length
				? yield* resolveModValueFx({
						...context,
						value: counter.max,
					})
				: counter.max?.base;
			const parsed = CounterBoundsSchema.safeParse({
				min,
				max,
			});
			if (!parsed.success)
				return yield* new CounterEvaluationError({
					itemId: item.id,
					counterUid: counter.uid,
					reason: "invalid-bounds",
				});
			const bounds = parsed.data;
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
	const items = runtime.items.slice();
	for (let index = 0; index < items.length; index++) {
		const item = items[index];
		const changed = replacements.get(item.id);
		if (changed === undefined) continue;
		facts.push(...changed.facts);
		items[index] = yield* reviseRuntimeItemFx({
			item: {
				...item,
				counters: changed.states,
			},
		});
	}
	const runtimeItemIndex = Option.getOrUndefined(yield* Effect.serviceOption(RuntimeItemIndexFx));
	runtimeItemIndex?.shareTopologyFn(runtime.items, items);
	return {
		runtime: {
			...runtime,
			items,
		},
		facts,
	};
});

/** Fresh preparations belong to this post-Reaction snapshot, not to the preceding wave or next Tick. */
export const settleCountersFx = Effect.fnUntraced(function* (
	runtime: RuntimeSchema.Type,
	spaces?: ReadonlySet<string>,
) {
	const queryCandidates = yield* createItemQueryCandidatesFx(runtime);
	const physicalContext = yield* createItemPhysicalContextReaderFx(runtime);
	const lightingSources = yield* createLightingSourcesFx(runtime);
	return yield* settleSnapshotCountersFx(runtime, spaces).pipe(
		Effect.provideService(ItemQueryCandidatesFx, queryCandidates),
		Effect.provideService(ItemPhysicalContextFx, physicalContext),
		Effect.provideService(LightingSourcesFx, lightingSources),
		Effect.provideService(RuntimeFx, {
			read: Effect.succeed(runtime),
		}),
	);
});
