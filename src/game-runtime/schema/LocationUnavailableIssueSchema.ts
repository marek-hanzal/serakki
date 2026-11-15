import { RuntimeIdSchema } from "~/runtime-identity/schema/RuntimeIdSchema";
import { z } from "zod";
import { RuntimeCheckIssueEnumSchema } from "~/game-runtime/schema/RuntimeCheckIssueEnumSchema";
import { BoardLocationSchema } from "~/item-location/schema/BoardLocationSchema";

/** A physical Item or retained origin refers to a disabled or out-of-bounds cell. */
export const LocationUnavailableIssueSchema = z
	.object({
		type: RuntimeCheckIssueEnumSchema.extract([
			"LocationUnavailable",
		]),
		itemId: RuntimeIdSchema,
		location: BoardLocationSchema,
	})
	.strict()
	.meta({
		id: "LocationUnavailableIssueSchema",
		description:
			"An Item or retained origin refers to a cell excluded by its active Space geometry.",
	});

export type LocationUnavailableIssueSchema = typeof LocationUnavailableIssueSchema;
export namespace LocationUnavailableIssueSchema {
	export type Type = z.infer<LocationUnavailableIssueSchema>;
}
