import { z } from "zod";
import { GameDiagnosticEventSchema } from "~/game-incident/schema/GameDiagnosticEventSchema";
export const GameDiagnosticHistoryEntrySchema = z
	.object({
		sequence: z.number().int().nonnegative(),
		observedAt: z.iso.datetime(),
		elapsedSincePreviousMs: z.number().int().nonnegative().nullable(),
		initial: z.boolean(),
		events: z.array(GameDiagnosticEventSchema).max(100),
		itemCount: z.number().int().nonnegative(),
		jobCount: z.number().int().nonnegative(),
		truncated: z.boolean(),
	})
	.strict();

export type GameDiagnosticHistoryEntrySchema = typeof GameDiagnosticHistoryEntrySchema;

export namespace GameDiagnosticHistoryEntrySchema {
	export type Type = z.infer<GameDiagnosticHistoryEntrySchema>;
}
