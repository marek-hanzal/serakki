import { z } from "zod";
import { DiagnosticValueSchema } from "~/application-diagnostics/schema/DiagnosticValueSchema";
import { GameDiagnosticItemReferenceSchema } from "~/game-incident/schema/GameDiagnosticItemReferenceSchema";

const EventSchema = z
	.object({
		type: z.string().min(1),
		details: DiagnosticValueSchema,
		relatedItems: z.array(GameDiagnosticItemReferenceSchema).max(100),
	})
	.strict();

export const GameDiagnosticHistoryEntrySchema = z
	.object({
		sequence: z.number().int().nonnegative(),
		observedAt: z.iso.datetime(),
		elapsedSincePreviousMs: z.number().int().nonnegative().nullable(),
		initial: z.boolean(),
		events: z.array(EventSchema).max(100),
		itemCount: z.number().int().nonnegative(),
		jobCount: z.number().int().nonnegative(),
		truncated: z.boolean(),
	})
	.strict();

export type GameDiagnosticHistoryEntrySchema = typeof GameDiagnosticHistoryEntrySchema;

export namespace GameDiagnosticHistoryEntrySchema {
	export type Type = z.infer<GameDiagnosticHistoryEntrySchema>;
}
