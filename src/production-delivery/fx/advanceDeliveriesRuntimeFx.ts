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
	const deliveryIds = runtime.items
		.filter(
			(item) =>
				item.location.scope === LocationScopeEnumSchema.enum.Delivery &&
				(spaces === undefined || spaces.has(item.location.origin.space)),
		)
		.map((item) => item.id)
		.sort((first, second) => first.localeCompare(second));
	if (deliveryIds.length === 0)
		return {
			events: [],
			runtime,
		} satisfies AdvanceDeliveriesRuntimeResult;
	let timersAdvanced = false;
	// All step-start travel earns time before any contact can revise another delivery.
	const items = runtime.items.map((item) => {
		if (
			item.location.scope !== LocationScopeEnumSchema.enum.Delivery ||
			(spaces !== undefined && !spaces.has(item.location.origin.space)) ||
			item.location.remainingDurationMs === 0
		)
			return item;
		timersAdvanced = true;
		return {
			...item,
			location: {
				...item.location,
				remainingDurationMs: Math.max(
					0,
					item.location.remainingDurationMs - SimulationStepMs,
				),
			},
		};
	});
	if (timersAdvanced) {
		const runtimeItemIndex = Option.getOrUndefined(
			yield* Effect.serviceOption(RuntimeItemIndexFx),
		);
		runtimeItemIndex?.shareTopologyFn(runtime.items, items);
	}
	let draft = timersAdvanced
		? {
				...runtime,
				items,
			}
		: runtime;
	let itemSlots = indexItemSlotsFn(draft.items);

	const events: GameEventSchema.Type[] = [];
	for (const itemId of deliveryIds) {
		const ordinal = itemSlots.get(itemId);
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
		// Slots remain valid across value changes; a changed identity layout must rebuild them.
		if (
			settledRuntime.items !== draft.items &&
			(settledRuntime.items.length !== draft.items.length ||
				!draft.items.every((item, index) => item.id === settledRuntime.items[index].id))
		)
			itemSlots = indexItemSlotsFn(settledRuntime.items);
		draft = settledRuntime;
		events.push(...settledEvents);
	}

	return {
		events,
		runtime: draft,
	} satisfies AdvanceDeliveriesRuntimeResult;
});
