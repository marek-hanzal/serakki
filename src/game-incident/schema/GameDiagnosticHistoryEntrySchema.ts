import { z } from "zod";
import { GameDiagnosticEventSchema } from "~/game-incident/schema/GameDiagnosticEventSchema";
import { GameDiagnosticJobReferenceSchema } from "~/game-incident/schema/GameDiagnosticJobReferenceSchema";
export const GameDiagnosticHistoryEntrySchema = z
	.object({
		sequence: z.number().int().nonnegative(),
		observedAt: z.iso.datetime(),
		elapsedSincePreviousMs: z.number().int().nonnegative().nullable(),
		initial: z.boolean(),
		events: z.array(GameDiagnosticEventSchema).max(100),
		itemCount: z.number().int().nonnegative(),
		jobCount: z.number().int().nonnegative(),
		jobsAdded: z.array(GameDiagnosticJobReferenceSchema).max(100),
		jobsRemoved: z.array(GameDiagnosticJobReferenceSchema).max(100),
		truncated: z.boolean(),
	})
	.strict();

export type GameDiagnosticHistoryEntrySchema = typeof GameDiagnosticHistoryEntrySchema;

export namespace GameDiagnosticHistoryEntrySchema {
	export type Type = z.infer<GameDiagnosticHistoryEntrySchema>;
}
