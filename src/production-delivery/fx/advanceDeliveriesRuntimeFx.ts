import { Effect, Option } from "effect";
import { RuntimeItemIndexFx } from "~/game-runtime/context/RuntimeItemIndexFx";

import type { GameEventSchema } from "~/game-event/schema/GameEventSchema";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import type { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import { LocationScopeEnumSchema } from "~/item-location/schema/LocationScopeEnumSchema";
import { settleItemDeliveryRuntimeFx } from "~/production-delivery/fx/settleItemDeliveryRuntimeFx";
import { SimulationStepMs } from "~/simulation-time/constant/SimulationStepMs";

interface AdvanceDeliveriesRuntimeResult {
	readonly events: readonly GameEventSchema.Type[];
	readonly runtime: RuntimeSchema.Type;
}

const indexItemSlotsFn = (items: readonly RuntimeItemSchema.Type[]) => {
	const firstSlotById = new Map<IdSchema.Type, number>();
	for (let ordinal = 0; ordinal < items.length; ordinal += 1) {
		const id = items[ordinal].id;
		if (!firstSlotById.has(id)) firstSlotById.set(id, ordinal);
	}
	return firstSlotById;
};

/** Advances and settles the step-start delivery identities in stable id order. */
export const advanceDeliveriesRuntimeFx = Effect.fnUntraced(function* (
	runtime: RuntimeSchema.Type,
	spaces?: ReadonlySet<IdSchema.Type>,
) {
	const runtimeItemIndex = Option.getOrUndefined(yield* Effect.serviceOption(RuntimeItemIndexFx));
	const population = runtimeItemIndex?.peekPopulationFn(runtime.items);
	const indexed = population?.hasDuplicateIds === false ? runtimeItemIndex : undefined;
	const candidates = population?.deliveries ?? runtime.items.keys();
	const deliveryOrdinals: number[] = [];
	for (const ordinal of candidates) {
		const item = runtime.items[ordinal];
		if (
			item.location.scope === LocationScopeEnumSchema.enum.Delivery &&
			(spaces === undefined || spaces.has(item.location.origin.space))
		)
			deliveryOrdinals.push(ordinal);
	}
	if (deliveryOrdinals.length === 0)
		return {
			events: [],
			runtime,
		} satisfies AdvanceDeliveriesRuntimeResult;
	let items = runtime.items;
	let ready = false;
	// All step-start travel earns time before any contact can revise another delivery.
	for (const ordinal of deliveryOrdinals) {
		const item = runtime.items[ordinal];
		if (item.location.scope !== LocationScopeEnumSchema.enum.Delivery) continue;
		const remainingDurationMs = Math.max(
			0,
			item.location.remainingDurationMs - SimulationStepMs,
		);
		ready ||= remainingDurationMs === 0;
		if (item.location.remainingDurationMs === 0) continue;
		if (items === runtime.items)
			items = [
				...items,
			];
		items[ordinal] = {
			...item,
			location: {
				...item.location,
				remainingDurationMs,
			},
		};
	}
	if (items !== runtime.items) runtimeItemIndex?.shareTopologyFn(runtime.items, items);
	let draft =
		items !== runtime.items
			? {
					...runtime,
					items,
				}
			: runtime;
	const events: GameEventSchema.Type[] = [];
	// Unique IDs prove no first contact can revise another delivery's readiness.
	// Malformed fallback still resolves frozen IDs to their first occurrence.
	if (!ready && indexed !== undefined)
		return {
			events,
			runtime: draft,
		} satisfies AdvanceDeliveriesRuntimeResult;
	const deliveryIds = deliveryOrdinals
		.map((ordinal) => runtime.items[ordinal].id)
		.sort((first, second) => first.localeCompare(second));
	let itemSlots =
		indexed === undefined
			? indexItemSlotsFn(draft.items)
			: new Map(
					deliveryOrdinals.map((ordinal) => [
						runtime.items[ordinal].id,
						ordinal,
					]),
				);
	for (const itemId of deliveryIds) {
		let ordinal = itemSlots.get(itemId);
		if (ordinal !== undefined && draft.items[ordinal]?.id !== itemId) {
			if (indexed === undefined) {
				itemSlots = indexItemSlotsFn(draft.items);
				ordinal = itemSlots.get(itemId);
			} else {
				const resolved = indexed.findSlotFn(draft.items, itemId);
				itemSlots.set(itemId, resolved);
				ordinal = resolved < 0 ? undefined : resolved;
			}
		}
		const liveItem = ordinal === undefined ? undefined : draft.items[ordinal];
		if (
			liveItem?.location.scope !== LocationScopeEnumSchema.enum.Delivery ||
			liveItem.location.remainingDurationMs !== 0
		)
			continue;
		const [, settledRuntime, settledEvents = []] = yield* settleItemDeliveryRuntimeFx({
			itemId,
			generation: liveItem.location.generation,
			runtime: draft,
		});
		if (indexed === undefined && settledRuntime.items !== draft.items) {
			const layoutChanged =
				settledRuntime.items.length !== draft.items.length ||
				!draft.items.every((item, index) => item.id === settledRuntime.items[index].id);
			if (layoutChanged) itemSlots = indexItemSlotsFn(settledRuntime.items);
		}
		// A later identity verifies its own hint against this exact settled snapshot.
		draft = settledRuntime;
		events.push(...settledEvents);
	}

	return {
		events,
		runtime: draft,
	} satisfies AdvanceDeliveriesRuntimeResult;
});
