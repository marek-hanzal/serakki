import { z } from "zod";
import { IdSchema } from "~/game-value/schema/IdSchema";
const sessionStartedSchema = z.object({
	applicationVersion: z.string().min(1),
	restored: z.boolean(),
	startedAt: z.iso.datetime(),
});

export const GameDiagnosticSessionStartedDataSchema = z.union([
	sessionStartedSchema
		.extend({
			packageId: IdSchema,
			contentHash: z.string().min(1),
			serakki: z.string().min(1),
			gameVersion: z.string().min(1),
		})
		.strict(),
	sessionStartedSchema
		.extend({
			projectId: IdSchema,
			projectRevision: z.number().int().nonnegative(),
		})
		.strict(),
]);

export type GameDiagnosticSessionStartedDataSchema = typeof GameDiagnosticSessionStartedDataSchema;

export namespace GameDiagnosticSessionStartedDataSchema {
	export type Type = z.infer<GameDiagnosticSessionStartedDataSchema>;
}
