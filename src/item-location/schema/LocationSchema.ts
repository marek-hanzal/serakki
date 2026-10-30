import { z } from "zod";

import { BoardLocationSchema } from "./BoardLocationSchema";
import { DeliveryLocationSchema } from "./DeliveryLocationSchema";
import { InputLocationSchema } from "./InputLocationSchema";
import { JobLocationSchema } from "./JobLocationSchema";
import { ReservedLocationSchema } from "./ReservedLocationSchema";
import { TerminalLocationSchema } from "./TerminalLocationSchema";
import { StackLocationSchema } from "./StackLocationSchema";

/**
 * The concrete runtime or persisted location owned by one live item.
 *
 * Grid locations expose board coordinates. Input locations keep
 * delivered materials attached to the exact owner line slot that buffers them.
 */
export const LocationSchema = z
	.discriminatedUnion("scope", [
		BoardLocationSchema,
		TerminalLocationSchema,
		DeliveryLocationSchema,
		InputLocationSchema,
		JobLocationSchema,
		ReservedLocationSchema,
		StackLocationSchema,
	])
	.meta({
		id: "LocationSchema",
		description:
			"The concrete grid, terminal-origin, delivery, line-input, reserved, consumed-job, or sleeping-stack location owned by one live item.",
	});

export type LocationSchema = typeof LocationSchema;

export namespace LocationSchema {
	export type Type = z.infer<LocationSchema>;
}
