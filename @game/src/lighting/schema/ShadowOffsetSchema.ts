import { z } from "zod";

/** Board-axis displacement of the shared shadow pivot, independent of artwork size. */
export const ShadowOffsetSchema = z
	.object({
		x: z
			.number()
			.describe(
				"Horizontal offset from the tile center, in percent of one tile; positive moves right.",
			),
		y: z
			.number()
			.describe(
				"Vertical offset from the tile center, in percent of one tile; positive moves down.",
			),
	})
	.strict()
	.meta({
		id: "ShadowOffsetSchema",
	});

export type ShadowOffsetSchema = typeof ShadowOffsetSchema;
export namespace ShadowOffsetSchema {
	export type Type = z.infer<ShadowOffsetSchema>;
}
