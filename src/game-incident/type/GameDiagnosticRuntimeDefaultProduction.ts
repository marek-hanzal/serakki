import { type GameDiagnosticItemReferenceSchema } from "~/game-incident/schema/GameDiagnosticItemReferenceSchema";
export interface GameDiagnosticRuntimeDefaultProduction {
	readonly owner: GameDiagnosticItemReferenceSchema.Type;
	readonly productionUid: string | null;
}
