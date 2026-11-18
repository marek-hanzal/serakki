import { OpaqueIdSchema } from "~/game-value/schema/OpaqueIdSchema";
import { z } from "zod";
import { DiagnosticValueSchema } from "~/application-diagnostics/schema/DiagnosticValueSchema";
import { diagnosticRecordLengthLimit } from "~/application-diagnostics/constant/diagnosticRecordLengthLimit";

export const DiagnosticRecordSchema = z
	.object({
		level: z.enum([
			"debug",
			"info",
			"warning",
			"error",
			"fatal",
		]),
		category: z.array(z.string().min(1).max(64)).min(1).max(8),
		event: z.string().min(1).max(120),
		sessionId: OpaqueIdSchema.optional(),
		data: z.record(z.string().max(100), DiagnosticValueSchema).optional(),
	})
	.strict()
	.refine((record) => JSON.stringify(record).length <= diagnosticRecordLengthLimit, {
		message: "Diagnostic record exceeds 64 KiB.",
	});

export type DiagnosticRecordSchema = typeof DiagnosticRecordSchema;

export namespace DiagnosticRecordSchema {
	export type Type = z.infer<DiagnosticRecordSchema>;
}
