import { Effect } from "effect";
import { isMatching } from "ts-pattern";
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
		runtime: RuntimeSchema.Type;
	}
}

/** Returns exact reserved identities to the surviving owner. Destruction of the
 * captured home room wins over relocation: detached reservations cannot escape it. */
export const releaseJobReservationsFx = Effect.fnUntraced(function* ({
	origin,
	ownershipRuntime,
	originItemId,
	reservations,
	runtime,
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
					!isMatching(
						{
							location: {
								scope: "reserved",
								jobId: reservation.location.jobId,
							},
						},
						current,
					)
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
				const ownerLocation = owner?.location;
				const returnOrigin = isMatching(
					{
						scope: "board",
					},
					ownerLocation,
				)
					? ownerLocation
					: origin;
				const placement = yield* placeRuntimeItemFx({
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
