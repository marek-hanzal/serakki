import { RuntimeIdSchema } from "~/runtime-identity/schema/RuntimeIdSchema";
import { z } from "zod";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { GameDiagnosticItemReferenceSchema } from "~/game-incident/schema/GameDiagnosticItemReferenceSchema";
export const GameDiagnosticJobReferenceSchema = z
	.object({
		jobId: RuntimeIdSchema,
		productionUid: IdSchema,
		owner: GameDiagnosticItemReferenceSchema,
	})
	.strict()
	.meta({
		id: "GameDiagnosticJobReferenceSchema",
	});

export type GameDiagnosticJobReferenceSchema = typeof GameDiagnosticJobReferenceSchema;

export namespace GameDiagnosticJobReferenceSchema {
	export type Type = z.infer<GameDiagnosticJobReferenceSchema>;
}
