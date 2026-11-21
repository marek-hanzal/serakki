import { z } from "zod";

import { DiagnosticCodeEnumSchema } from "~studio/game-config-diagnostic/schema/DiagnosticCodeEnumSchema";
import { DiagnosticSeverityEnumSchema } from "~studio/game-config-diagnostic/schema/DiagnosticSeverityEnumSchema";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { ResourceTypeSchema } from "~/game-config-resource/schema/ResourceTypeSchema";
import { BaseDiagnosticSchema } from "./BaseDiagnosticSchema";

export const ResourceTypeMismatchDiagnosticSchema = z
	.object({
		...BaseDiagnosticSchema.shape,
		code: DiagnosticCodeEnumSchema.extract([
			"ResourceTypeMismatch",
		]),
		severity: DiagnosticSeverityEnumSchema.extract([
			"Error",
		]),
		resourceUid: IdSchema,
		expectedType: ResourceTypeSchema,
		actualType: ResourceTypeSchema,
	})
	.strict()
	.meta({
		id: "ResourceTypeMismatchDiagnosticSchema",
	});
