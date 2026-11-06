import type { BoardLocationSchema } from "~/item-location/schema/BoardLocationSchema";
import { Effect, Option } from "effect";

import type { GameEventSchema } from "~/game-event/schema/GameEventSchema";
import { ItemNotOnBoardError } from "~/item-location/error/ItemNotOnBoardError";
import { LocationScopeEnumSchema } from "~/item-location/schema/LocationScopeEnumSchema";
import { placeRuntimeItemFx } from "~/item-placement/fx/placeRuntimeItemFx";
import { narrowBoardRuntimeItemFn } from "~/game-runtime/fn/narrowBoardRuntimeItemFn";
import type { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import { RuntimeItemIndexFx } from "~/game-runtime/context/RuntimeItemIndexFx";

export namespace releaseOwnerInputsFx {
	export interface Props {
		owner: RuntimeItemSchema.Type;
		origin?: BoardLocationSchema.Type;
		runtime: RuntimeSchema.Type;
	}

	export interface Result {
		readonly events: readonly GameEventSchema.Type[];
		readonly runtime: RuntimeSchema.Type;
	}
}

/**
 * Returns every direct buffered root from its explicit physical origin or Board owner through the
 * canonical existing-item placement path with exact visible placement facts.
 */
export const releaseOwnerInputsFx = Effect.fnUntraced(function* ({
	owner,
	origin,
	runtime,
}: releaseOwnerInputsFx.Props) {
	const index = Option.getOrUndefined(yield* Effect.serviceOption(RuntimeItemIndexFx));
	const held = index?.peekDeliveryPopulationFn(runtime.items)?.held;
	const length = held?.length ?? runtime.items.length;
	const bufferedItems: RuntimeItemSchema.Type[] = [];
	// Held membership includes Job/Reserved roots; scope and owner remain current value reads.
	for (let ordinal = 0; ordinal < length; ordinal += 1) {
		const item = runtime.items[held === undefined ? ordinal : held[ordinal]];
		if (
			item.location.scope === LocationScopeEnumSchema.enum.Input &&
			item.location.ownerItemId === owner.id
		)
			bufferedItems.push(item);
	}
	if (bufferedItems.length === 0) {
		return {
			events: [],
			runtime,
		} satisfies releaseOwnerInputsFx.Result;
	}
	const physicalOrigin =
		origin ?? Option.getOrUndefined(narrowBoardRuntimeItemFn(owner))?.location;
	if (physicalOrigin === undefined) {
		return yield* Effect.fail(
			new ItemNotOnBoardError({
				itemId: owner.id,
				location: owner.location,
			}),
		);
	}

	let state: releaseOwnerInputsFx.Result = {
		events: [],
		runtime: {
			...runtime,
			items: runtime.items.filter((item) => item.id !== owner.id),
		},
	};

	for (const bufferedItem of bufferedItems) {
		if (!state.runtime.items.some((item) => item.id === bufferedItem.id)) continue;
		const placement = yield* placeRuntimeItemFx({
			itemId: bufferedItem.id,
			origin: physicalOrigin,
			originItemId: owner.id,
			runtime: state.runtime,
		});
		state = {
			events: [
				...state.events,
				...placement.events,
			],
			runtime: placement.runtime,
		};
	}

	return state;
});
