import { type GameDiagnosticHistory } from "~/game-incident/type/GameDiagnosticHistory";
import { type GameDiagnosticFailure } from "~/game-incident/type/GameDiagnosticFailure";
import { type GameDiagnosticIdentity } from "~/game-incident/type/GameDiagnosticIdentity";
import { type GameDiagnosticSource } from "~/game-incident/type/GameDiagnosticSource";
export interface GameDiagnosticSession {
	readonly identity: GameDiagnosticIdentity;
	readonly history: GameDiagnosticHistory;
	readonly failure: GameDiagnosticFailure | null;
	readonly source: GameDiagnosticSource;
}
