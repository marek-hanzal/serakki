import { z } from "zod";

export const diagnosticRecordLengthLimit = 65_536;

export type DiagnosticValue =
	| null
	| boolean
	| number
	| string
	| ReadonlyArray<DiagnosticValue>
	| {
			readonly [key: string]: DiagnosticValue;
	  };

export const DiagnosticValueSchema: z.ZodType<DiagnosticValue> = z.lazy(() =>
	z.union([
		z.null(),
		z.boolean(),
		z.number().finite(),
		z.string().max(8_192),
		z.array(DiagnosticValueSchema).max(100),
		z.record(z.string().max(100), DiagnosticValueSchema),
	]),
);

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
		sessionId: z.string().min(1).max(100).optional(),
		data: z.record(z.string().max(100), DiagnosticValueSchema).optional(),
	})
	.strict()
	.refine((record) => JSON.stringify(record).length <= diagnosticRecordLengthLimit, {
		message: "Diagnostic record exceeds 64 KiB.",
	});

export type DiagnosticRecord = z.infer<typeof DiagnosticRecordSchema>;
