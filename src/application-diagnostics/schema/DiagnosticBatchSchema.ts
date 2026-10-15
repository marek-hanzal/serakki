import { z } from "zod";
import { DiagnosticRecordSchema } from "~/application-diagnostics/schema/DiagnosticRecordSchema";
import { ApplicationLogRecordSchema } from "~/application-diagnostics/schema/ApplicationLogRecordSchema";

export const diagnosticBatchRecordLimit = 512;
export const diagnosticBatchByteLimit = 1024 * 1024;

/** Ordered best-effort telemetry; incident snapshots use their separate immediate transport. */
export const DiagnosticBatchSchema = z
	.object({
		records: z
			.discriminatedUnion("type", [
				z
					.object({
						type: z.literal("diagnostic"),
						record: DiagnosticRecordSchema,
					})
					.strict(),
				z
					.object({
						type: z.literal("application"),
						record: ApplicationLogRecordSchema,
					})
					.strict(),
			])
			.array()
			.min(1)
			.max(diagnosticBatchRecordLimit),
	})
	.strict()
	.refine(
		(batch) =>
			new TextEncoder().encode(JSON.stringify(batch)).byteLength <= diagnosticBatchByteLimit,
		{
			message: "Diagnostic batch exceeds 1 MiB.",
		},
	);
export type DiagnosticBatchSchema = typeof DiagnosticBatchSchema;
export namespace DiagnosticBatchSchema {
	export type Type = z.infer<DiagnosticBatchSchema>;
}
