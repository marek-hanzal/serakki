import { z } from "zod";
import { BaseDiagnosticSchema } from "./BaseDiagnosticSchema";
import { DiagnosticCodeEnumSchema } from "./DiagnosticCodeEnumSchema";
import { DiagnosticSeverityEnumSchema } from "./DiagnosticSeverityEnumSchema";

export const InvalidOutcomePositionDiagnosticSchema = z
	.object({
		...BaseDiagnosticSchema.shape,
		code: DiagnosticCodeEnumSchema.extract([
			"OutcomePositionInvalid",
		]),
		severity: DiagnosticSeverityEnumSchema.extract([
			"Error",
		]),
	})
	.strict()
	.meta({
		id: "InvalidOutcomePositionDiagnosticSchema",
		description:
			"An Item outcome origin lies outside its authored destination Board dimensions.",
	});

export type InvalidOutcomePositionDiagnosticSchema = typeof InvalidOutcomePositionDiagnosticSchema;
export namespace InvalidOutcomePositionDiagnosticSchema {
	export type Type = z.infer<InvalidOutcomePositionDiagnosticSchema>;
}
