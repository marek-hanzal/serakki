import { z } from "zod";

export const MaterialSectionSearchSchema = z.object({
	section: z
		.enum([
			"artwork",
			"normal",
			"roughness",
			"metallic",
			"specular",
			"translucency",
			"selfLight",
			"emissive",
			"glow",
			"delete",
		])
		.optional()
		.catch(undefined),
});
