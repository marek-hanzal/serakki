import { readItemPhysicalContextFx } from "~/item-location/fx/readItemPhysicalContextFx";
import { placeRuntimeItemBestEffortFx } from "~/item-placement/fx/placeRuntimeItemBestEffortFx";
import { Effect } from "effect";
import { discardRuntimeItemOwnedStateFx } from "~/game-runtime/fx/discardRuntimeItemOwnedStateFx";
import { removeRuntimeItemIdentityFx } from "~/game-runtime/fx/removeRuntimeItemIdentityFx";

import type { IdSchema } from "~/game-value/schema/IdSchema";
import type { BoardLocationSchema } from "~/item-location/schema/BoardLocationSchema";
import { placeRuntimeItemFx } from "~/item-placement/fx/placeRuntimeItemFx";
import type { ReservedRuntimeItemSchema } from "~/game-runtime/schema/ReservedRuntimeItemSchema";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import type { RuntimeEventResult } from "~/game-runtime/type/RuntimeEventResult";

export namespace releaseJobReservationsFx {
	export interface Props {
		origin: BoardLocationSchema.Type;
		ownershipRuntime: RuntimeSchema.Type;
		originItemId: IdSchema.Type;
		reservations: readonly ReservedRuntimeItemSchema.Type[];
		overflow?: "discard";
		runtime: RuntimeSchema.Type;
	}
}

/** Returns exact reserved identities to the surviving owner. Destruction of the
 * captured home room wins over relocation: detached reservations cannot escape it. */
export const releaseJobReservationsFx = Effect.fn("releaseJobReservationsFx")(function* ({
	origin,
	ownershipRuntime,
	originItemId,
	reservations,
	runtime,
	overflow,
}: releaseJobReservationsFx.Props) {
	return yield* Effect.reduce(
		reservations,
		(): RuntimeEventResult => ({
			events: [],
			runtime,
		}),
		(state, reservation) =>
			Effect.gen(function* () {
				const current = state.runtime.items.find((item) => item.id === reservation.id);
				if (
					current === undefined ||
					current.location.scope !== "reserved" ||
					current.location.jobId !== reservation.location.jobId
				)
					return state;
				if (!Object.hasOwn(state.runtime.spaceUidByInstance, origin.space)) {
					// This is room destruction, not overflow or material expiry. No
					// refund, terminal outcome or fallback destination may revive it.
					const detached = yield* discardRuntimeItemOwnedStateFx({
						ownerItemId: current.id,
						ownershipRuntime,
						runtime: state.runtime,
					});
					const removed = yield* removeRuntimeItemIdentityFx({
						item: current,
						ownershipRuntime,
						runtime: detached.runtime,
					});
					return {
						runtime: removed.runtime,
						events: [
							...state.events,
							...detached.events,
							...removed.events,
						],
					};
				}
				const owner = state.runtime.items.find((item) => item.id === originItemId);
				const returnOrigin =
					owner !== undefined &&
					(owner.location.scope === "board" || owner.location.scope === "stack")
						? (yield* readItemPhysicalContextFx({
								item: owner,
								runtime: state.runtime,
							})).origin
						: origin;
				const placement = yield* overflow === "discard"
					? placeRuntimeItemBestEffortFx({
							itemId: reservation.id,
							origin: returnOrigin,
							originItemId,
							runtime: state.runtime,
							source: "reservation",
						})
					: placeRuntimeItemFx({
							itemId: reservation.id,
							origin: returnOrigin,
							originItemId,
							runtime: state.runtime,
						});
				return {
					events: [
						...state.events,
						...placement.events,
					],
					runtime: placement.runtime,
				};
			}),
	);
});
