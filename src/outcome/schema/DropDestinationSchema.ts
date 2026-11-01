import { z } from "zod";
import { IdSchema } from "~/game-value/schema/IdSchema";
export const DropDestinationSchema = z
	.union([
		z.literal("previous"),
		z
			.object({
				type: z.literal("space"),
				spaceUid: IdSchema,
			})
			.strict(),
		z
			.object({
				type: z.literal("inventory"),
				spaceUid: IdSchema,
				owner: z
					.enum([
						"self",
						"merge-target",
					])
					.describe(
						"The exact Self or captured Merge receiver owns the room. merge-target requires a Merge Line use.",
					),
			})
			.strict(),
	])
	.meta({
		id: "DropDestinationSchema",
		description:
			"Explicit Item placement destination; omission keeps the captured placement anchor. This never navigates the player.",
	});
export type DropDestinationSchema = typeof DropDestinationSchema;
export namespace DropDestinationSchema {
	export type Type = z.infer<DropDestinationSchema>;
}
