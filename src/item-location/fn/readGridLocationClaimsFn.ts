import type { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";
import type { BoardLocationSchema } from "~/item-location/schema/BoardLocationSchema";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";

export namespace readGridLocationClaimsFn {
	export interface Claim {
		readonly itemId: string;
		readonly location: BoardLocationSchema.Type;
	}
}

/** Reads each canonical Board occupant in Runtime order. */
export const readGridLocationClaimsFn = ({
	runtime,
	items = runtime.items,
}: {
	readonly runtime: RuntimeSchema.Type;
	/** Optional complete population for the queried Space. */
	readonly items?: readonly RuntimeItemSchema.Type[];
}) => {
	const claims: readGridLocationClaimsFn.Claim[] = [];
	for (const item of items) {
		claims.push({
			itemId: item.id,
			location: item.location,
		});
	}
	return claims;
};
