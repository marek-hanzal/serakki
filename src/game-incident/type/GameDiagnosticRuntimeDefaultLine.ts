import { type GameDiagnosticItemReferenceSchema } from "~/game-incident/schema/GameDiagnosticItemReferenceSchema";
export interface GameDiagnosticRuntimeDefaultLine {
	readonly owner: GameDiagnosticItemReferenceSchema.Type;
	readonly lineUid: string | null;
}
