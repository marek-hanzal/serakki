import { z } from "zod";

export const EditorMcpStatusSchema = z.discriminatedUnion("type", [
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

export type EditorMcpStatus = z.infer<typeof EditorMcpStatusSchema>;
