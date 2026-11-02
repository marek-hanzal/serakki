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

const indexItemsFn = (items: readonly RuntimeItemSchema.Type[]) => {
	const itemsById = new Map<IdSchema.Type, RuntimeItemSchema.Type>();
	for (const item of items) {
		if (!itemsById.has(item.id)) itemsById.set(item.id, item);
	}
	return itemsById;
};

/** Advances and settles the step-start delivery identities in stable id order. */
export const advanceDeliveriesRuntimeFx = Effect.fnUntraced(function* (
	runtime: RuntimeSchema.Type,
) {
	const deliveryIds = runtime.items
		.filter((item) => item.location.scope === LocationScopeEnumSchema.enum.Delivery)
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
	let itemsById = indexItemsFn(draft.items);

	const events: GameEventSchema.Type[] = [];
	for (const itemId of deliveryIds) {
		const liveItem = itemsById.get(itemId);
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
		// Settlement may revise or remove other identities; re-index its exact current population.
		if (settledRuntime.items !== draft.items) itemsById = indexItemsFn(settledRuntime.items);
		draft = settledRuntime;
		events.push(...settledEvents);
	}

	return {
		events,
		runtime: draft,
	} satisfies AdvanceDeliveriesRuntimeResult;
});
