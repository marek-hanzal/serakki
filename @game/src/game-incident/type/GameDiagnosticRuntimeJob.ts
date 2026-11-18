import { type GameDiagnosticJobReferenceSchema } from "~/game-incident/schema/GameDiagnosticJobReferenceSchema";
export interface GameDiagnosticRuntimeJob extends GameDiagnosticJobReferenceSchema.Type {
	readonly durationMs: number;
	readonly remainingMs: number;
}
