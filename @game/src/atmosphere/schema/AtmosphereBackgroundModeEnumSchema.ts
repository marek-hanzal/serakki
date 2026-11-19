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
