import { GameEventEnumSchema } from "~/game-event/schema/GameEventEnumSchema";
import { Effect, Option } from "effect";
import { RuntimeItemIndexFx } from "~/game-runtime/context/RuntimeItemIndexFx";
import type { EngineFact } from "~/game-event/type/EngineFact";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import { readItemPhysicalContextFx } from "~/item-location/fx/readItemPhysicalContextFx";
import { selectItemLineFx } from "~/item-definition/fx/selectItemLineFx";
import { attemptItemTimerLineFx } from "~/item-schedule/fx/attemptItemTimerLineFx";
import { advanceScheduleFn } from "~/item-schedule/fn/advanceScheduleFn";

/** Advances the boundary cohort; a due stimulus is consumed before its one atomic attempt. */
export const advanceItemSchedulesFx = Effect.fnUntraced(function* ({
	stepStart,
	runtime,
}: {
	readonly stepStart: RuntimeSchema.Type;
	readonly runtime: RuntimeSchema.Type;
}) {
	const runtimeItemIndex = Option.getOrUndefined(yield* Effect.serviceOption(RuntimeItemIndexFx));
	let draft = runtime;
	let items = runtime.items;
	// Positions are hints for this fixed cohort; removed IDs never return. Value-only
	// Outcomes keep them valid, while every read verifies its ID before using the slot.
	let itemIndexes = readItemIndexesFn(items);
	const facts: EngineFact[] = [];
	const owners = stepStart.items
		.filter((item) => item.schedule !== undefined)
		.sort((first, second) => first.id.localeCompare(second.id));
	for (const snapshot of owners) {
		let itemIndex = itemIndexes.get(snapshot.id);
		if (itemIndex !== undefined && items[itemIndex]?.id !== snapshot.id) {
			itemIndexes = readItemIndexesFn(items);
			itemIndex = itemIndexes.get(snapshot.id);
		}
		if (itemIndex === undefined) continue;
		const item = items[itemIndex];
		if (item === undefined) continue;
		const state = item.schedule;
		// Replacement earns no time from the replaced identity's boundary.
		if (state === undefined || state !== snapshot.schedule) continue;
		const advanced = advanceScheduleFn({
			lifetime: item.item.lifetime,
			interval: item.item.interval,
			state,
		});
		if (advanced === undefined) continue;
		const { schedule, pulse, lifetimeDue } = advanced;
		// Clock-only writes share fresh scratch until a reader pins it; never mutate that snapshot later.
		if (items === draft.items)
			items = [
				...items,
			];
		items[itemIndex] = {
			...item,
			schedule,
		};
		if (lifetimeDue) {
			if (draft.items !== items) runtimeItemIndex?.shareTopologyFn(draft.items, items);
			draft = withClockUpdatesFn(draft, items);
			facts.push({
				type: GameEventEnumSchema.enum.ItemExpired,
				itemId: item.id,
				itemUid: item.item.uid,
				location: (yield* readItemPhysicalContextFx({
					item,
					runtime: draft,
				})).origin,
			});
		}
		// Held interval clocks retain their phase, but only a Board owner emits a pulse.
		const due = [
			...(pulse && item.location.scope === "board"
				? [
						"interval" as const,
					]
				: []),
			...(lifetimeDue
				? [
						"lifetime" as const,
					]
				: []),
		];
		for (const type of due) {
			let currentIndex = itemIndexes.get(item.id);
			if (currentIndex !== undefined && items[currentIndex]?.id !== item.id) {
				itemIndexes = readItemIndexesFn(items);
				currentIndex = itemIndexes.get(item.id);
			}
			const current = currentIndex === undefined ? undefined : items[currentIndex];
			if (current === undefined || current.schedule !== schedule) break;
			if (current.item[type]?.lines.length === 0) continue;
			if (draft.items !== items) runtimeItemIndex?.shareTopologyFn(draft.items, items);
			draft = withClockUpdatesFn(draft, items);
			const { origin } = yield* readItemPhysicalContextFx({
				item: current,
				runtime: draft,
			});
			const randomSeed = `serakki:${type}:v2:${item.id}:${item.item.uid}:${state.pulseSequence ?? 0}`;
			const line = yield* selectItemLineFx({
				item: current,
				type,
				origin,
				runtime: draft,
				randomSeed,
			});
			if (line === undefined) continue;
			const attempted = yield* attemptItemTimerLineFx({
				item: current,
				line,
				type,
				origin,
				runtime: draft,
				randomSeed,
			});
			items = attempted.runtime.items;
			draft = attempted.runtime;
			facts.push(...attempted.facts);
		}
	}
	if (draft.items !== items) runtimeItemIndex?.shareTopologyFn(draft.items, items);
	return {
		runtime: withClockUpdatesFn(draft, items),
		facts,
	};
});

const readItemIndexesFn = (items: RuntimeSchema.Type["items"]) =>
	new Map(
		items.map(
			(item, index) =>
				[
					item.id,
					index,
				] as const,
		),
	);

const withClockUpdatesFn = (runtime: RuntimeSchema.Type, items: RuntimeSchema.Type["items"]) =>
	runtime.items === items
		? runtime
		: {
				...runtime,
				items,
			};
