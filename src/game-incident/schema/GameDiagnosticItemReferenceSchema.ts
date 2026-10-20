import { z } from "zod";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { GameDiagnosticItemDefinitionReferenceSchema } from "~/game-incident/schema/GameDiagnosticItemDefinitionReferenceSchema";
export const GameDiagnosticItemReferenceSchema = z
	.object({
		runtimeItemId: IdSchema.nullable(),
		definition: GameDiagnosticItemDefinitionReferenceSchema.nullable(),
	})
	.strict();

export type GameDiagnosticItemReferenceSchema = typeof GameDiagnosticItemReferenceSchema;

export namespace GameDiagnosticItemReferenceSchema {
	export type Type = z.infer<GameDiagnosticItemReferenceSchema>;
}
