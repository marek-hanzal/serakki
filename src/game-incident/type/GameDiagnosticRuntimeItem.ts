import { type DiagnosticValueSchema } from "~/application-diagnostics/schema/DiagnosticValueSchema";
import { type GameDiagnosticItemReferenceSchema } from "~/game-incident/schema/GameDiagnosticItemReferenceSchema";
export interface GameDiagnosticRuntimeItem {
	readonly item: GameDiagnosticItemReferenceSchema.Type;
	readonly remainingUnits?: number;
	readonly remainingDurationMs?: number;
	readonly location: DiagnosticValueSchema.Type;
}
