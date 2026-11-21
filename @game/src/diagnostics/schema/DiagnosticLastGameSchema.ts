import { z } from "zod";

/** Portable last-played metadata stored beside the diagnostic logs on both hosts. */
export const DiagnosticLastGameSchema = z
	.object({
		packageId: z.string().min(1),
		contentHash: z.string().min(1),
		version: z.string().min(1),
		serakki: z.string().min(1),
	})
	.strict();
export type DiagnosticLastGameSchema = typeof DiagnosticLastGameSchema;
export namespace DiagnosticLastGameSchema {
	export type Type = z.infer<DiagnosticLastGameSchema>;
}
