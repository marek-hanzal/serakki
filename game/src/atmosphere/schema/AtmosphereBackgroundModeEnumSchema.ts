import { z } from "zod";

export const AtmosphereBackgroundModeEnumSchema = z
	.enum([
		"normal",
		"repeat",
	])
	.meta({
		id: "AtmosphereBackgroundModeEnumSchema",
		description:
			"One centered Material image or a repeating pattern; both retain camera parallax.",
	});
export type AtmosphereBackgroundModeEnumSchema = typeof AtmosphereBackgroundModeEnumSchema;
export namespace AtmosphereBackgroundModeEnumSchema {
	export type Type = z.infer<AtmosphereBackgroundModeEnumSchema>;
}
