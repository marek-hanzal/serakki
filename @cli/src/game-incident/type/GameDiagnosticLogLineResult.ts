import { type GameDiagnosticSourceIssue } from "~/game-incident/type/GameDiagnosticSourceIssue";
import { type GameDiagnosticLogRecord } from "~cli/game-incident/type/GameDiagnosticLogRecord";
export type GameDiagnosticLogLineResult =
	| {
			readonly ok: true;
			readonly record: GameDiagnosticLogRecord;
	  }
	| {
			readonly ok: false;
			readonly issue: GameDiagnosticSourceIssue;
	  };
