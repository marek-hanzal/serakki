import { z } from "zod";

export const AtmosphereLightingModeEnumSchema = z
	.enum([
		"off",
		"fixed",
		"cycle",
	])
	.meta({
		id: "AtmosphereLightingModeEnumSchema",
	});
export type AtmosphereLightingModeEnumSchema = typeof AtmosphereLightingModeEnumSchema;
export namespace AtmosphereLightingModeEnumSchema {
	export type Type = z.infer<AtmosphereLightingModeEnumSchema>;
}
