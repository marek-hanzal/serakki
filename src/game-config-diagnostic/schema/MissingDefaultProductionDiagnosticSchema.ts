import { z } from "zod";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { BaseDiagnosticSchema } from "./BaseDiagnosticSchema";
import { DiagnosticCodeEnumSchema } from "./DiagnosticCodeEnumSchema";
import { DiagnosticSeverityEnumSchema } from "./DiagnosticSeverityEnumSchema";

/** Structural authoring advice; temporary runtime unavailability is not a config warning. */
export const MissingDefaultProductionDiagnosticSchema = z
	.object({
		...BaseDiagnosticSchema.shape,
		code: DiagnosticCodeEnumSchema.extract([
			"ItemMissingDefaultProduction",
		]),
		severity: DiagnosticSeverityEnumSchema.extract([
			"Warning",
		]),
		ownerItemUid: IdSchema,
		purpose: z.enum([
			"ui",
			"trigger",
		]),
	})
	.strict()
	.meta({
		id: "MissingDefaultProductionDiagnosticSchema",
	});

export type MissingDefaultProductionDiagnosticSchema =
	typeof MissingDefaultProductionDiagnosticSchema;
export namespace MissingDefaultProductionDiagnosticSchema {
	export type Type = z.infer<MissingDefaultProductionDiagnosticSchema>;
}
