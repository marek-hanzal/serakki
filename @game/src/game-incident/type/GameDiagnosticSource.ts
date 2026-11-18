import { type GameDiagnosticSourceIssue } from "~/game-incident/type/GameDiagnosticSourceIssue";
export interface GameDiagnosticSource {
	readonly fileCount: number;
	readonly parsedRecords: number;
	readonly issues: readonly GameDiagnosticSourceIssue[];
}
