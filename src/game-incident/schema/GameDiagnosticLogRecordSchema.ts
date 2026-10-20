import { z } from "zod";
import { DiagnosticValueSchema } from "~/application-diagnostics/schema/DiagnosticValueSchema";
/** Exact LogTape JSON-lines record emitted by Serakki's process diagnostic sink. */
export const GameDiagnosticLogRecordSchema = z
	.object({
		"@timestamp": z.iso.datetime(),
		level: z.enum([
			"DEBUG",
			"INFO",
			"WARNING",
			"ERROR",
			"FATAL",
		]),
		message: z.string().min(1),
		logger: z.string().min(1),
		properties: z.record(z.string(), DiagnosticValueSchema),
	})
	.strict();

export type GameDiagnosticLogRecordSchema = typeof GameDiagnosticLogRecordSchema;

export namespace GameDiagnosticLogRecordSchema {
	export type Type = z.infer<GameDiagnosticLogRecordSchema>;
}
