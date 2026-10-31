import type { IdSchema } from "~/game-value/schema/IdSchema";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";

import { isOutboundDeliveryFn } from "~/production-delivery/fn/isOutboundDeliveryFn";
import type { readLineInputDeliveryClaimsFn } from "~/production-delivery/fn/readLineInputDeliveryClaimsFn";

export namespace indexLineInputDeliveryClaimsFn {
	export type Output = ReadonlyMap<
		IdSchema.Type,
		ReadonlyMap<IdSchema.Type, readonly readLineInputDeliveryClaimsFn.Claim[]>
	>;
}

/** Groups outbound claims by exact owner and line without changing delivery order. */
export const indexLineInputDeliveryClaimsFn = (
	runtime: RuntimeSchema.Type,
): indexLineInputDeliveryClaimsFn.Output => {
	const byOwner = new Map<
		IdSchema.Type,
		Map<IdSchema.Type, readLineInputDeliveryClaimsFn.Claim[]>
	>();
	for (const item of runtime.items) {
		if (!isOutboundDeliveryFn(item)) continue;
		const delivery = item;
		const target = delivery.location.target;
		let byLine = byOwner.get(target.ownerItemId);
		if (byLine === undefined) {
			byLine = new Map();
			byOwner.set(target.ownerItemId, byLine);
		}
		let claims = byLine.get(target.executionUid);
		if (claims === undefined) {
			claims = [];
			byLine.set(target.executionUid, claims);
		}
		claims.push({
			delivery,
			inputIndex: target.inputIndex,
		});
	}
	return byOwner;
};
