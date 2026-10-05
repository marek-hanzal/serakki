import { z } from "zod";

/** Discovery for the running Editor's private local API, independent of MCP settings. */
export const EditorRuntimeMetadataSchema = z
	.object({
		port: z.number().int().min(1).max(65535),
		pid: z.number().int().positive(),
		token: z.string().regex(/^[a-f0-9]{64}$/u),
	})
	.strict();
export type EditorRuntimeMetadataSchema = typeof EditorRuntimeMetadataSchema;
export namespace EditorRuntimeMetadataSchema {
	export type Type = z.infer<EditorRuntimeMetadataSchema>;
}
