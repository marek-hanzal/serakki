import { z } from "zod";

export const AtmosphereColorSchema = z
	.string()
	.regex(/^#[\da-fA-F]{6}$/u, "Use a six-digit RGB color such as #FFD080.")
	.meta({
		id: "AtmosphereColorSchema",
	});
