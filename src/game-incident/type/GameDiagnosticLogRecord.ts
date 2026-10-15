import type { DiagnosticValueSchema } from "~/application-diagnostics/schema/DiagnosticValueSchema";
import type { GameDiagnosticSourceIssue } from "~/game-incident/type/GameDiagnosticSession";

export interface GameDiagnosticLogRecord {
	readonly file: number;
	readonly line: number;
	readonly timestamp: string;
	readonly event: string;
	readonly sessionId: string | null;
	readonly data: Readonly<Record<string, DiagnosticValueSchema.Type>>;
}

export type GameDiagnosticLogLineResult =
	| {
			readonly ok: true;
			readonly record: GameDiagnosticLogRecord;
	  }
	| {
			readonly ok: false;
			readonly issue: GameDiagnosticSourceIssue;
	  };
