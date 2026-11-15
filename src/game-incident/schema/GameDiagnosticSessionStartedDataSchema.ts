import { OpaqueIdSchema } from "~/game-value/schema/OpaqueIdSchema";
import { z } from "zod";
const sessionStartedSchema = z.object({
	applicationVersion: z.string().min(1),
	restored: z.boolean(),
	startedAt: z.iso.datetime(),
});

export const GameDiagnosticSessionStartedDataSchema = z.union([
	sessionStartedSchema
		.extend({
			packageId: OpaqueIdSchema,
			contentHash: z.string().min(1),
			serakki: z.string().min(1),
			gameVersion: z.string().min(1),
		})
		.strict(),
	sessionStartedSchema
		.extend({
			projectId: OpaqueIdSchema,
			projectRevision: z.number().int().nonnegative(),
		})
		.strict(),
]);
