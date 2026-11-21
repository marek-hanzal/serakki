import { z } from "zod";

import { DiagnosticCodeEnumSchema } from "~studio/game-config-diagnostic/schema/DiagnosticCodeEnumSchema";
import { DiagnosticSeverityEnumSchema } from "~studio/game-config-diagnostic/schema/DiagnosticSeverityEnumSchema";

import { IdSchema } from "~/game-value/schema/IdSchema";
import { BaseDiagnosticSchema } from "./BaseDiagnosticSchema";

export const UnusedResourceDiagnosticSchema = z
	.object({
		...BaseDiagnosticSchema.shape,
		code: DiagnosticCodeEnumSchema.extract([
			"ResourceUnused",
		]),
		severity: DiagnosticSeverityEnumSchema.extract([
			"Warning",
		]),
		resourceUid: IdSchema,
	})
	.strict()
	.meta({
		id: "UnusedResourceDiagnosticSchema",
	});
