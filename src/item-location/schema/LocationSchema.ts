import { z } from "zod";

import { BoardLocationSchema } from "./BoardLocationSchema";
import { DeliveryLocationSchema } from "./DeliveryLocationSchema";
import { InputLocationSchema } from "./InputLocationSchema";
import { ReservedLocationSchema } from "./ReservedLocationSchema";

/**
 * The concrete runtime or persisted location owned by one live item.
 *
 * Grid locations expose board coordinates. Input locations keep
 * delivered materials attached to the exact owner line slot that buffers them.
 */
export const LocationSchema = z
	.discriminatedUnion("scope", [
		BoardLocationSchema,
		DeliveryLocationSchema,
		InputLocationSchema,
		ReservedLocationSchema,
	])
	.meta({
		id: "LocationSchema",
		description:
			"The concrete grid, delivery, line-input or reserved location owned by one live item.",
	});

export type LocationSchema = typeof LocationSchema;

export namespace LocationSchema {
	export type Type = z.infer<LocationSchema>;
}
