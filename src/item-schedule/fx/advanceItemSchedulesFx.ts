import { Effect, Option } from "effect";
import { RuntimeItemIndexFx } from "~/game-runtime/context/RuntimeItemIndexFx";
import type { EngineFact } from "~/game-event/type/EngineFact";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import { advanceScheduleFn } from "~/item-schedule/fn/advanceScheduleFn";
import { readRuntimeSpaceItemsFx } from "~/game-runtime/fx/readRuntimeSpaceItemsFx";
import { attemptOutcomePlanFx } from "~/outcome/fx/attemptOutcomePlanFx";

/** Advances the boundary cohort; a due stimulus is consumed before its one atomic attempt. */
export const advanceItemSchedulesFx = Effect.fnUntraced(function* ({
	stepStart,
	runtime,
	spaces,
	stepStartItems,
}: {
	readonly stepStart: RuntimeSchema.Type;
	readonly runtime: RuntimeSchema.Type;
	readonly spaces?: ReadonlySet<string>;
	/** Already selected from this exact stepStart and scope before lifecycle work. */
	readonly stepStartItems?: ReadonlyArray<RuntimeSchema.Type["items"][number]>;
}) {
	const owners = (stepStartItems ?? (yield* readRuntimeSpaceItemsFx(stepStart, spaces)))
		.filter((item) => item.schedule !== undefined)
		.sort((first, second) => first.id.localeCompare(second.id));
	const facts: EngineFact[] = [];
	if (owners.length === 0)
		return {
			runtime,
			facts,
		};
	const runtimeItemIndex = Option.getOrUndefined(yield* Effect.serviceOption(RuntimeItemIndexFx));
	const indexed =
		runtimeItemIndex?.readPopulationFn(runtime.items).hasDuplicateIds === false
			? runtimeItemIndex
			: undefined;
	let draft = runtime;
	let items = runtime.items;
	// Positions are hints for this fixed cohort; removed IDs never return. Value-only
	// Outcomes keep them valid, while every read verifies its ID before using the slot.
	let itemIndexes =
		indexed === undefined
			? readItemIndexesFn(items)
			: new Map(
					owners.map((item) => [
						item.id,
						indexed.findSlotFn(draft.items, item.id),
					]),
				);
	const readSlotFx = (itemId: IdSchema.Type) =>
		Effect.sync(() => {
			const hint = itemIndexes.get(itemId);
			if (hint === undefined || hint < 0) return undefined;
			if (items[hint]?.id === itemId) return hint;
			if (indexed === undefined) {
				itemIndexes = readItemIndexesFn(items);
				return itemIndexes.get(itemId);
			}
			// Clock scratch can change values only. Resolve layout changes from the last
			// pinned draft, never prepare the still-mutable scratch as a snapshot key.
			const ordinal = indexed.findSlotFn(draft.items, itemId);
			itemIndexes.set(itemId, ordinal);
			return ordinal < 0 ? undefined : ordinal;
		});
	for (const snapshot of owners) {
		const itemIndex = yield* readSlotFx(snapshot.id);
		if (itemIndex === undefined) continue;
		const item = items[itemIndex];
		if (item === undefined) continue;
		const state = item.schedule;
		// Replacement earns no time from the replaced identity's boundary.
		if (state === undefined || state !== snapshot.schedule) continue;
		const advanced = advanceScheduleFn({
			interval: item.item.interval,
			state,
		});
		if (advanced === undefined) continue;
		const { schedule, due } = advanced;
		// Clock-only writes share fresh scratch until a reader pins it; never mutate that snapshot later.
		if (items === draft.items)
			items = [
				...items,
			];
		items[itemIndex] = {
			...item,
			schedule,
		};
		for (const { uid, pulseSequence } of due) {
			const currentIndex = yield* readSlotFx(item.id);
			const current = currentIndex === undefined ? undefined : items[currentIndex];
			if (current === undefined || current.schedule !== schedule) break;
			const timer = current.item.interval?.find((entry) => entry.uid === uid);
			if (timer === undefined) continue;
			if (draft.items !== items) runtimeItemIndex?.shareTopologyFn(draft.items, items);
			draft = withClockUpdatesFn(draft, items);
			const origin = current.location;
			const randomSeed = JSON.stringify([
				"item-interval",
				item.id,
				item.item.uid,
				uid,
				pulseSequence,
			]);
			const attempted = yield* attemptOutcomePlanFx({
				definitions: current.item,
				subject: current,
				origin,
				outcome: timer,
				available: timer.available,
				runtime: draft,
				randomSeed: JSON.stringify([
					"timer-outcome",
					randomSeed,
				]),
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
