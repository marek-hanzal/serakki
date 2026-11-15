import { RuntimeIdSchema } from "~/runtime-identity/schema/RuntimeIdSchema";
import { z } from "zod";

import { RuntimeCheckIssueEnumSchema } from "~/game-runtime/schema/RuntimeCheckIssueEnumSchema";
// Invalid Runtime scalars remain exact diagnostic values without emitting non-JSON numbers.
const DiagnosticTimeSchema = z.union([
	z.number(),
	z.enum([
		"NaN",
		"Infinity",
		"-Infinity",
	]),
]);

export const JobTimeInvalidIssueSchema = z
	.object({
		type: RuntimeCheckIssueEnumSchema.extract([
			"JobTimeInvalid",
		]),
		jobId: RuntimeIdSchema,
		durationMs: DiagnosticTimeSchema,
		remainingMs: DiagnosticTimeSchema,
		reason: z.enum([
			"invalid-duration",
			"invalid-remaining",
			"remaining-exceeds-duration",
		]),
	})
	.strict();
export type JobTimeInvalidIssueSchema = typeof JobTimeInvalidIssueSchema;
export namespace JobTimeInvalidIssueSchema {
	export type Type = z.infer<JobTimeInvalidIssueSchema>;
}
