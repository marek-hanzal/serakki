import { z } from "zod";

import { DiagnosticCodeEnumSchema } from "~studio/game-config-diagnostic/schema/DiagnosticCodeEnumSchema";
import { DiagnosticSeverityEnumSchema } from "~studio/game-config-diagnostic/schema/DiagnosticSeverityEnumSchema";
import { DiagnosticRecordEntityEnumSchema } from "~studio/game-config-diagnostic/schema/DiagnosticRecordEntityEnumSchema";

import { IdSchema } from "~/game-value/schema/IdSchema";
import { BaseDiagnosticSchema } from "./BaseDiagnosticSchema";

export const MissingReferenceDiagnosticSchema = z
	.object({
		...BaseDiagnosticSchema.shape,
		code: DiagnosticCodeEnumSchema.extract([
			"ConfigMissingReference",
		]),
		severity: DiagnosticSeverityEnumSchema.extract([
			"Error",
		]),
		reference: DiagnosticRecordEntityEnumSchema,
		referenceId: IdSchema,
	})
	.strict()
	.meta({
		id: "MissingReferenceDiagnosticSchema",
		description: "A completed config references a canonical record that does not exist.",
	});
