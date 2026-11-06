import { z } from "zod";
import { AtmosphereColorSchema } from "~/atmosphere/schema/AtmosphereColorSchema";

export const AtmosphereFogSchema = z
	.object({
		ambientColor: AtmosphereColorSchema.describe(
			"Independent ambient color of ground mist. Its strength follows Board ambient intensity; Item lights add their own colors directly.",
		),
		density: z
			.number()
			.min(0)
			.max(2)
			.describe(
				"Extinction per Board cell at ground level. 0 disables fog and its GPU passes.",
			),
		height: z
			.number()
			.min(0.05)
			.max(4)
			.describe(
				"Height in Board cells where density smoothly reaches zero. No Item or volumetric shadows.",
			),
	})
	.strict()
	.meta({
		id: "AtmosphereFogSchema",
	});

export type AtmosphereFogSchema = typeof AtmosphereFogSchema;
export namespace AtmosphereFogSchema {
	export type Type = z.infer<AtmosphereFogSchema>;
}
