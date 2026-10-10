import { Option } from "effect";

import type { IdSchema } from "~/game-value/schema/IdSchema";
import { narrowDeliveryRuntimeItemFn } from "~/game-runtime/fn/narrowDeliveryRuntimeItemFn";
import type { DeliveryRuntimeItemSchema } from "~/game-runtime/schema/DeliveryRuntimeItemSchema";
import type { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";

export namespace readLineInputDeliveryClaimsFn {
	export interface Claim {
		readonly delivery: DeliveryRuntimeItemSchema.Type;
		readonly inputIndex: number;
	}
}

type OutboundDelivery = DeliveryRuntimeItemSchema.Type & {
	readonly location: Extract<
		DeliveryRuntimeItemSchema.Type["location"],
		{
			readonly phase: "outbound";
		}
	>;
};

const isOutboundDeliveryFn = (item: RuntimeItemSchema.Type): item is OutboundDelivery => {
	const delivery = narrowDeliveryRuntimeItemFn(item);
	return Option.isSome(delivery) && delivery.value.location.phase === "outbound";
};

/** Reads ordered outbound soft claims for one exact line or material-input slot. */
export const readLineInputDeliveryClaimsFn = ({
	inputIndex,
	lineUid,
	ownerItemId,
	runtime,
}: {
	readonly inputIndex?: number;
	readonly lineUid: IdSchema.Type;
	readonly ownerItemId: IdSchema.Type;
	readonly runtime: RuntimeSchema.Type;
}) => {
	const claims: readLineInputDeliveryClaimsFn.Claim[] = [];
	for (const item of runtime.items) {
		if (!isOutboundDeliveryFn(item)) continue;
		const delivery = item;
		if (
			delivery.location.target.ownerItemId !== ownerItemId ||
			delivery.location.target.lineUid !== lineUid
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
		let claims = byLine.get(target.lineUid);
		if (claims === undefined) {
			claims = [];
			byLine.set(target.lineUid, claims);
		}
		claims.push({
			delivery,
			inputIndex: target.inputIndex,
		});
	}
	return byOwner;
};
