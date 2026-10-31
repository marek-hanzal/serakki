import { z } from "zod";

import { BoardLocationSchema } from "~/item-location/schema/BoardLocationSchema";
import { LocationScopeEnumSchema } from "~/item-location/schema/LocationScopeEnumSchema";

/** An unpublished Stack/Restore candidate retaining its exact physical origin. */
export const TerminalLocationSchema = z
	.object({
		scope: LocationScopeEnumSchema.extract([
			"Terminal",
		]),
		origin: BoardLocationSchema,
	})
	.strict()
	.meta({
		id: "TerminalLocationSchema",
		description:
			"An unpublished Stack/Restore candidate; commit and hydration reject this location.",
	});

export type TerminalLocationSchema = typeof TerminalLocationSchema;

export namespace TerminalLocationSchema {
	export type Type = z.infer<TerminalLocationSchema>;
}
