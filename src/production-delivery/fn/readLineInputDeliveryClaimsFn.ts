import type { IdSchema } from "~/game-value/schema/IdSchema";
import type { DeliveryRuntimeItemSchema } from "~/game-runtime/schema/DeliveryRuntimeItemSchema";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";

import { isOutboundDeliveryFn } from "~/production-delivery/fn/isOutboundDeliveryFn";

export namespace readLineInputDeliveryClaimsFn {
	export interface Claim {
		readonly delivery: DeliveryRuntimeItemSchema.Type;
		readonly inputIndex: number;
	}
}

/** Reads ordered outbound soft claims for one exact line or material-input slot. */
export const readLineInputDeliveryClaimsFn = ({
	inputIndex,
	executionUid,
	ownerItemId,
	runtime,
}: {
	readonly inputIndex?: number;
	readonly executionUid: IdSchema.Type;
	readonly ownerItemId: IdSchema.Type;
	readonly runtime: RuntimeSchema.Type;
}) => {
	const claims: readLineInputDeliveryClaimsFn.Claim[] = [];
	for (const item of runtime.items) {
		if (!isOutboundDeliveryFn(item)) continue;
		const delivery = item;
		if (
			delivery.location.target.ownerItemId !== ownerItemId ||
			delivery.location.target.executionUid !== executionUid
		) {
			continue;
		}
		const target = delivery.location.target;
		if (inputIndex !== undefined && target.inputIndex !== inputIndex) continue;
		claims.push({
			delivery,
			inputIndex: target.inputIndex,
		});
	}
	return claims;
};
