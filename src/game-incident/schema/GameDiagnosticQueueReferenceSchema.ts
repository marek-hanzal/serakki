import { z } from "zod";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { GameDiagnosticItemReferenceSchema } from "~/game-incident/schema/GameDiagnosticItemReferenceSchema";
export const GameDiagnosticQueueReferenceSchema = z
	.object({
		requestId: IdSchema,
		productionUid: IdSchema,
		owner: GameDiagnosticItemReferenceSchema,
	})
	.strict();

export type GameDiagnosticQueueReferenceSchema = typeof GameDiagnosticQueueReferenceSchema;

export namespace GameDiagnosticQueueReferenceSchema {
	export type Type = z.infer<GameDiagnosticQueueReferenceSchema>;
}
