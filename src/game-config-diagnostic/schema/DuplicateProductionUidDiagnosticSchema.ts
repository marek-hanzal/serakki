import { z } from "zod";

import { DiagnosticCodeEnumSchema } from "~/game-config-diagnostic/schema/DiagnosticCodeEnumSchema";
import { DiagnosticSeverityEnumSchema } from "~/game-config-diagnostic/schema/DiagnosticSeverityEnumSchema";

import { IdSchema } from "~/game-value/schema/IdSchema";
import { DiagnosticPathSchema } from "./DiagnosticPathSchema";
import { BaseDiagnosticSchema } from "./BaseDiagnosticSchema";

export const DuplicateProductionUidDiagnosticSchema = z
	.object({
		...BaseDiagnosticSchema.shape,
		code: DiagnosticCodeEnumSchema.extract([
			"ProductionDuplicateUid",
		]),
		severity: DiagnosticSeverityEnumSchema.extract([
			"Error",
		]),
		ownerItemUid: IdSchema,
		productionUid: IdSchema,
		paths: z.tuple([
			DiagnosticPathSchema,
			DiagnosticPathSchema,
		]),
	})
	.strict()
	.meta({
		id: "DuplicateProductionUidDiagnosticSchema",
		description:
			"Two Productions use the same project-wide UID; paths identify both owners and occurrences.",
	});

export type DuplicateProductionUidDiagnosticSchema = typeof DuplicateProductionUidDiagnosticSchema;
export namespace DuplicateProductionUidDiagnosticSchema {
	export type Type = z.infer<DuplicateProductionUidDiagnosticSchema>;
}
