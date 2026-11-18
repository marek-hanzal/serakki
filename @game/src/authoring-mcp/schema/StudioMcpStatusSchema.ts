import { z } from "zod";

export const StudioMcpStatusSchema = z.discriminatedUnion("type", [
	z
		.object({
			type: z.literal("inactive"),
		})
		.strict(),
	z
		.object({
			type: z.literal("ready"),
		})
		.strict(),
	z
		.object({
			type: z.literal("unavailable"),
			message: z.string().min(1),
		})
		.strict(),
]);

export type StudioMcpStatusSchema = typeof StudioMcpStatusSchema;

export namespace StudioMcpStatusSchema {
	export type Type = z.infer<StudioMcpStatusSchema>;
}
