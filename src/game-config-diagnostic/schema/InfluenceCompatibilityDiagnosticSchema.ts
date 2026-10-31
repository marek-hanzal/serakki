import { z } from "zod";
import { BaseDiagnosticSchema } from "./BaseDiagnosticSchema";
import { IdSchema } from "~/game-value/schema/IdSchema";

export const InfluenceCompatibilityDiagnosticSchema = z
	.object({
		...BaseDiagnosticSchema.shape,
		code: z.literal("influence:incompatible"),
		severity: z.literal("error"),
		reference: z.literal("influence"),
		referenceId: IdSchema,
	})
	.strict()
	.meta({
		id: "InfluenceCompatibilityDiagnosticSchema",
		description:
			"An Influence exists but its change type or selected endpoint is incompatible with this consumer.",
	});
export type InfluenceCompatibilityDiagnosticSchema = typeof InfluenceCompatibilityDiagnosticSchema;
export namespace InfluenceCompatibilityDiagnosticSchema {
	export type Type = z.infer<InfluenceCompatibilityDiagnosticSchema>;
}
