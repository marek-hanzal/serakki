import { z } from "zod";

import { DiagnosticCodeEnumSchema } from "~studio/game-config-diagnostic/schema/DiagnosticCodeEnumSchema";
import { DiagnosticSeverityEnumSchema } from "~studio/game-config-diagnostic/schema/DiagnosticSeverityEnumSchema";

import { NonEmptyStringSchema } from "~/game-value/schema/NonEmptyStringSchema";
import { BaseDiagnosticSchema } from "./BaseDiagnosticSchema";

export const StartInvalidDiagnosticSchema = z
	.object({
		...BaseDiagnosticSchema.shape,
		code: DiagnosticCodeEnumSchema.extract([
			"StartInvalid",
		]),
		severity: DiagnosticSeverityEnumSchema.extract([
			"Error",
		]),
		failureTag: NonEmptyStringSchema,
	})
	.strict()
	.meta({
		id: "StartInvalidDiagnosticSchema",
		description: "The configured start state cannot be materialized as a valid runtime.",
	});

export type StartInvalidDiagnosticSchema = typeof StartInvalidDiagnosticSchema;

export namespace StartInvalidDiagnosticSchema {
	export type Type = z.infer<StartInvalidDiagnosticSchema>;
}
