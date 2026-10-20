import { z } from "zod";
import { GameDiagnosticHistoryEntrySchema } from "~/game-incident/schema/GameDiagnosticHistoryEntrySchema";
export const GameDiagnosticRuntimeCommittedDataSchema = z
	.object({
		sequence: z.number().int().nonnegative(),
		eventCount: z.number().int().nonnegative(),
		eventTypes: z.array(z.string().min(1)).max(100),
		eventTypesTruncated: z.boolean(),
		history: GameDiagnosticHistoryEntrySchema,
		historyTruncated: z.boolean(),
	})
	.strict();

export type GameDiagnosticRuntimeCommittedDataSchema =
	typeof GameDiagnosticRuntimeCommittedDataSchema;

export namespace GameDiagnosticRuntimeCommittedDataSchema {
	export type Type = z.infer<GameDiagnosticRuntimeCommittedDataSchema>;
}
