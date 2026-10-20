import { z } from "zod";
import { DiagnosticValueSchema } from "~/application-diagnostics/schema/DiagnosticValueSchema";
import { GameDiagnosticItemReferenceSchema } from "~/game-incident/schema/GameDiagnosticItemReferenceSchema";
export const GameDiagnosticEventSchema = z
	.object({
		type: z.string().min(1),
		details: DiagnosticValueSchema,
		relatedItems: z.array(GameDiagnosticItemReferenceSchema).max(100),
	})
	.strict();

export type GameDiagnosticEventSchema = typeof GameDiagnosticEventSchema;

export namespace GameDiagnosticEventSchema {
	export type Type = z.infer<GameDiagnosticEventSchema>;
}
