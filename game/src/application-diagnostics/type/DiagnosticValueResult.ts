import { type DiagnosticValueSchema } from "~/application-diagnostics/schema/DiagnosticValueSchema";
export interface DiagnosticValueResult {
	readonly value: DiagnosticValueSchema.Type;
	readonly truncated: boolean;
}
