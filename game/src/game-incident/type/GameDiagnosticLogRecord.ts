import { type DiagnosticValueSchema } from "~/application-diagnostics/schema/DiagnosticValueSchema";
export interface GameDiagnosticLogRecord {
	readonly file: number;
	readonly line: number;
	readonly timestamp: string;
	readonly event: string;
	readonly sessionId: string | null;
	readonly data: Readonly<Record<string, DiagnosticValueSchema.Type>>;
}
