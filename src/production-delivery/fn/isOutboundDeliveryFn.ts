import { Option } from "effect";

import { narrowDeliveryRuntimeItemFn } from "~/game-runtime/fn/narrowDeliveryRuntimeItemFn";
import type { DeliveryRuntimeItemSchema } from "~/game-runtime/schema/DeliveryRuntimeItemSchema";
import type { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";

type OutboundDelivery = DeliveryRuntimeItemSchema.Type & {
	readonly location: Extract<
		DeliveryRuntimeItemSchema.Type["location"],
		{
			readonly phase: "outbound";
		}
	>;
};

export const isOutboundDeliveryFn = (item: RuntimeItemSchema.Type): item is OutboundDelivery => {
	const delivery = narrowDeliveryRuntimeItemFn(item);
	return Option.isSome(delivery) && delivery.value.location.phase === "outbound";
};
