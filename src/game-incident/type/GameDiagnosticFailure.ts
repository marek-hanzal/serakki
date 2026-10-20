import { type DiagnosticValueSchema } from "~/application-diagnostics/schema/DiagnosticValueSchema";
import { type GameDiagnosticItemReferenceSchema } from "~/game-incident/schema/GameDiagnosticItemReferenceSchema";
export interface GameDiagnosticFailure {
	readonly source: string;
	readonly sequence: number;
	readonly observedAt: string;
	readonly error: DiagnosticValueSchema.Type;
	readonly errorTruncated: boolean;
	readonly relatedItems: readonly GameDiagnosticItemReferenceSchema.Type[];
	readonly relatedItemsTruncated: boolean;
}
