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
	});
export type LightFalloffSchema = typeof LightFalloffSchema;
export namespace LightFalloffSchema {
	export type Type = z.infer<LightFalloffSchema>;
}
