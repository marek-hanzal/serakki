import { z } from "zod";

export const LightFalloffSchema = z
	.enum([
		"physical",
		"linear",
		"soft",
		"ring",
	])
	.meta({
		id: "LightFalloffSchema",
		description:
			"Preset distance profile reaching zero at the source radius: physical is a softened inverse-square core, linear fades evenly, soft fades smoothly, ring starts dark and peaks halfway out.",
	});
export type LightFalloffSchema = typeof LightFalloffSchema;
export namespace LightFalloffSchema {
	export type Type = z.infer<LightFalloffSchema>;
}
