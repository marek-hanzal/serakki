import { z } from "zod";

/** Board-relative travel; softness is the fraction of the Board occupied by the moving front. */
export const AtmosphereSweepSchema = z
	.object({
		angle: z
			.number()
			.min(0)
			.max(360)
			.nullable()
			.describe("Travel angle in Board coordinates; null blends uniformly."),
		irregularity: z
			.number()
			.min(0)
			.max(0.5)
			.describe("Smooth bending of the front; zero keeps it straight."),
		softness: z.number().min(0.05).max(1),
	})
	.strict()
	.meta({
		id: "AtmosphereSweepSchema",
	});
export type AtmosphereSweepSchema = typeof AtmosphereSweepSchema;
export namespace AtmosphereSweepSchema {
	export type Type = z.infer<AtmosphereSweepSchema>;
}
