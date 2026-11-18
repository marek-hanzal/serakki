import { z } from "zod";
import { RuntimeIdSchema } from "~/runtime-identity/schema/RuntimeIdSchema";
import { GameDiagnosticItemDefinitionReferenceSchema } from "~/game-incident/schema/GameDiagnosticItemDefinitionReferenceSchema";
export const GameDiagnosticItemReferenceSchema = z
	.object({
		runtimeItemId: RuntimeIdSchema.nullable(),
		definition: GameDiagnosticItemDefinitionReferenceSchema.nullable(),
	})
	.strict();

export type GameDiagnosticItemReferenceSchema = typeof GameDiagnosticItemReferenceSchema;

export namespace GameDiagnosticItemReferenceSchema {
	export type Type = z.infer<GameDiagnosticItemReferenceSchema>;
}
