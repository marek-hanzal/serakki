import { z } from "zod";

import { EditorMcpNgrokDomainSchema } from "./EditorMcpNgrokDomainSchema";

export const EditorMcpNgrokSettingsSchema = z
	.object({
		authtoken: z.string().trim().min(1).max(2_048),
		domain: EditorMcpNgrokDomainSchema,
	})
	.strict();

export type EditorMcpNgrokSettingsSchema = typeof EditorMcpNgrokSettingsSchema;

export namespace EditorMcpNgrokSettingsSchema {
	export type Type = z.infer<EditorMcpNgrokSettingsSchema>;
}

export const EditorMcpConfigurationSchema = EditorMcpNgrokSettingsSchema.extend({
	type: z.literal("ngrok"),
}).strict();

export type EditorMcpConfigurationSchema = typeof EditorMcpConfigurationSchema;

export namespace EditorMcpConfigurationSchema {
	export type Type = z.infer<EditorMcpConfigurationSchema>;
}
