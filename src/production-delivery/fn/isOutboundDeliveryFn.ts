import { LocationScopeEnumSchema } from "~/item-location/schema/LocationScopeEnumSchema";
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

export const isOutboundDeliveryFn = (item: RuntimeItemSchema.Type): item is OutboundDelivery =>
	item.location.scope === LocationScopeEnumSchema.enum.Delivery &&
	item.location.phase === "outbound";
