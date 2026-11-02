import type { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";
import type { BoardLocationSchema } from "~/item-location/schema/BoardLocationSchema";
import { LocationScopeEnumSchema } from "~/item-location/schema/LocationScopeEnumSchema";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";

export namespace readGridLocationClaimsFn {
	export interface Claim {
		readonly itemId: string;
		readonly kind: "delivery-origin" | "occupant";
		readonly location: BoardLocationSchema.Type;
	}
}

/**
 * Reads every canonical grid-cell owner, including the return leases implied by deliveries.
 *
 * A delivery origin stays claimed until the same transition either commits the complete item
 * elsewhere or returns the item home. There are no placeholder runtime items.
 */
export const readGridLocationClaimsFn = ({
	runtime,
	items = runtime.items,
}: {
	readonly runtime: RuntimeSchema.Type;
	/** Optional complete physical population for the queried Space, including delivery roots. */
	readonly items?: readonly RuntimeItemSchema.Type[];
}) => {
	const claims: readGridLocationClaimsFn.Claim[] = [];
	for (const item of items) {
		if (item.location.scope === LocationScopeEnumSchema.enum.Board) {
			claims.push({
				itemId: item.id,
				kind: "occupant",
				location: item.location,
			});
			continue;
		}
		if (item.location.scope === LocationScopeEnumSchema.enum.Delivery) {
			claims.push({
				itemId: item.id,
				kind: "delivery-origin",
				location: item.location.origin,
			});
		}
	}
	return claims;
};
