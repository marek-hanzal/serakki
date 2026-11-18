import { GameDiagnosticHistoryEntrySchema } from "~/game-incident/schema/GameDiagnosticHistoryEntrySchema";
export interface GameDiagnosticHistory {
	readonly retainedLimit: number;
	readonly totalEntries: number;
	readonly entries: readonly GameDiagnosticHistoryEntrySchema.Type[];
}
