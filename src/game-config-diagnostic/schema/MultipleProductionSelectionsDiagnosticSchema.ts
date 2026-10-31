import { z } from "zod";

import { IdSchema } from "~/game-value/schema/IdSchema";
import { DiagnosticCodeEnumSchema } from "~/game-config-diagnostic/schema/DiagnosticCodeEnumSchema";
import { DiagnosticSeverityEnumSchema } from "~/game-config-diagnostic/schema/DiagnosticSeverityEnumSchema";

import { DiagnosticPathSchema } from "./DiagnosticPathSchema";
import { BaseDiagnosticSchema } from "./BaseDiagnosticSchema";

export const MultipleProductionSelectionsDiagnosticSchema = z
	.object({
		...BaseDiagnosticSchema.shape,
		code: DiagnosticCodeEnumSchema.extract([
			"ProductionMultipleSelections",
		]),
		severity: DiagnosticSeverityEnumSchema.extract([
			"Error",
		]),
		ownerItemUid: IdSchema,
		selection: z.literal("default"),
		productionUids: z.tuple([
			IdSchema,
			IdSchema,
		]),
		paths: z.tuple([
			DiagnosticPathSchema,
			DiagnosticPathSchema,
		]),
	})
	.strict()
	.meta({
		id: "MultipleProductionSelectionsDiagnosticSchema",
		description: "Two Productions owned by one Item are both marked as the authored Default.",
	});

export type MultipleProductionSelectionsDiagnosticSchema =
	typeof MultipleProductionSelectionsDiagnosticSchema;
export namespace MultipleProductionSelectionsDiagnosticSchema {
	export type Type = z.infer<MultipleProductionSelectionsDiagnosticSchema>;
}
