import { z } from "zod";
import { DiagnosticValueSchema } from "~/application-diagnostics/schema/DiagnosticValueSchema";
import { GameDiagnosticItemReferenceSchema } from "~/game-incident/schema/GameDiagnosticItemReferenceSchema";
export const GameDiagnosticSessionFailedDataSchema = z
	.object({
		source: z.string().min(1),
		error: DiagnosticValueSchema,
		errorTruncated: z.boolean(),
		sequence: z.number().int().nonnegative(),
		lastCommitted: DiagnosticValueSchema,
		lastCommittedTruncated: z.boolean(),
		relatedItems: z.array(GameDiagnosticItemReferenceSchema).max(100),
		relatedItemsTruncated: z.boolean(),
	})
	.strict();

export type GameDiagnosticSessionFailedDataSchema = typeof GameDiagnosticSessionFailedDataSchema;

export namespace GameDiagnosticSessionFailedDataSchema {
	export type Type = z.infer<GameDiagnosticSessionFailedDataSchema>;
}
