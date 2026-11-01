import { z } from "zod";

import { DiagnosticCodeEnumSchema } from "~/game-config-diagnostic/schema/DiagnosticCodeEnumSchema";
import { DiagnosticSeverityEnumSchema } from "~/game-config-diagnostic/schema/DiagnosticSeverityEnumSchema";

import { IdSchema } from "~/game-value/schema/IdSchema";
import { DiagnosticPathSchema } from "./DiagnosticPathSchema";
import { BaseDiagnosticSchema } from "./BaseDiagnosticSchema";

export const DuplicateLineUidDiagnosticSchema = z
	.object({
		...BaseDiagnosticSchema.shape,
		code: DiagnosticCodeEnumSchema.extract([
			"LineDuplicateUid",
		]),
		severity: DiagnosticSeverityEnumSchema.extract([
			"Error",
		]),
		ownerItemUid: IdSchema.optional(),
		ownerSpaceUid: IdSchema.optional(),
		lineUid: IdSchema,
		paths: z.tuple([
			DiagnosticPathSchema,
			DiagnosticPathSchema,
		]),
	})
	.strict()
	.refine(
		(value) => (value.ownerItemUid !== undefined) !== (value.ownerSpaceUid !== undefined),
		"A duplicate Line diagnostic identifies exactly one authored Item or Space owner.",
	)
	.meta({
		id: "DuplicateLineUidDiagnosticSchema",
		oneOf: [
			{
				required: [
					"ownerItemUid",
				],
				not: {
					required: [
						"ownerSpaceUid",
					],
				},
			},
			{
				required: [
					"ownerSpaceUid",
				],
				not: {
					required: [
						"ownerItemUid",
					],
				},
			},
		],
		description:
			"Two local Line definitions use the same project-wide UID; paths identify both owners and occurrences.",
	});

export type DuplicateLineUidDiagnosticSchema = typeof DuplicateLineUidDiagnosticSchema;
export namespace DuplicateLineUidDiagnosticSchema {
	export type Type = z.infer<DuplicateLineUidDiagnosticSchema>;
}
