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

export type EditorMcpStatusSchema = typeof EditorMcpStatusSchema;

export namespace EditorMcpStatusSchema {
	export type Type = z.infer<EditorMcpStatusSchema>;
}
