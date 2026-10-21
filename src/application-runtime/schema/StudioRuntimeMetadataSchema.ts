import { z } from "zod";

/** Discovery for the running Studio's private local API, independent of MCP settings. */
export const StudioRuntimeMetadataSchema = z
	.object({
		port: z.number().int().min(1).max(65535),
		pid: z.number().int().positive(),
		token: z.string().regex(/^[a-f0-9]{64}$/u),
	})
	.strict();
export type StudioRuntimeMetadataSchema = typeof StudioRuntimeMetadataSchema;
export namespace StudioRuntimeMetadataSchema {
	export type Type = z.infer<StudioRuntimeMetadataSchema>;
}
