import { z } from "zod";

type DiagnosticValueData =
	| null
	| boolean
	| number
	| string
	| ReadonlyArray<DiagnosticValueData>
	| {
			readonly [key: string]: DiagnosticValueData;
	  };

export const DiagnosticValueSchema: z.ZodType<DiagnosticValueData> = z.lazy(() =>
	z.union([
		z.null(),
		z.boolean(),
		z.number().finite(),
		z.string().max(8_192),
		z.array(DiagnosticValueSchema).max(100),
		z.record(z.string().max(100), DiagnosticValueSchema),
	]),
);
export type DiagnosticValueSchema = typeof DiagnosticValueSchema;
export namespace DiagnosticValueSchema {
	export type Type = z.infer<DiagnosticValueSchema>;
}
