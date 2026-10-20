import { z } from "zod";
import { IdSchema } from "~/game-value/schema/IdSchema";
export const GameDiagnosticItemDefinitionReferenceSchema = z
	.object({
		itemUid: IdSchema,
		title: z.string(),
	})
	.strict();

export type GameDiagnosticItemDefinitionReferenceSchema =
	typeof GameDiagnosticItemDefinitionReferenceSchema;

export namespace GameDiagnosticItemDefinitionReferenceSchema {
	export type Type = z.infer<GameDiagnosticItemDefinitionReferenceSchema>;
}
