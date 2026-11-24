import { z } from "zod";

export const AtmosphereBackgroundModeEnumSchema = z
	.enum([
		"normal",
		"repeat",
	])
	.meta({
		id: "AtmosphereBackgroundModeEnumSchema",
		description:
			"Normal centers one Material image; Repeat tiles it and applies the background drift. Both keep camera parallax.",
	});
