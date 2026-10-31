import { z } from "zod";
import { DiagnosticValueSchema } from "~/application-diagnostics/schema/DiagnosticValueSchema";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { GameDiagnosticEventSchema } from "~/game-incident/schema/GameDiagnosticEventSchema";
import { GameDiagnosticItemReferenceSchema } from "~/game-incident/schema/GameDiagnosticItemReferenceSchema";
import { GameDiagnosticJobReferenceSchema } from "~/game-incident/schema/GameDiagnosticJobReferenceSchema";
import { GameDiagnosticQueueReferenceSchema } from "~/game-incident/schema/GameDiagnosticQueueReferenceSchema";
const GameDiagnosticDefaultProductionChangeSchema = z
	.object({
		owner: GameDiagnosticItemReferenceSchema,
		previousProductionUid: IdSchema.nullable(),
		productionUid: IdSchema.nullable(),
	})
	.strict();

const GameDiagnosticDeliverySchema = z
	.object({
		item: GameDiagnosticItemReferenceSchema,
		generation: z.number().int().nonnegative(),
		phase: z.enum([
			"outbound",
			"returning",
		]),
		origin: DiagnosticValueSchema,
		endpoint: DiagnosticValueSchema,
	})
	.strict();

export const GameDiagnosticHistoryEntrySchema = z
	.object({
		sequence: z.number().int().nonnegative(),
		observedAt: z.iso.datetime(),
		elapsedSincePreviousMs: z.number().int().nonnegative().nullable(),
		initial: z.boolean(),
		events: z.array(GameDiagnosticEventSchema).max(100),
		itemCount: z.number().int().nonnegative(),
		jobCount: z.number().int().nonnegative(),
		queueCount: z.number().int().nonnegative(),
		jobsAdded: z.array(GameDiagnosticJobReferenceSchema).max(100),
		jobsRemoved: z.array(GameDiagnosticJobReferenceSchema).max(100),
		queueAdded: z.array(GameDiagnosticQueueReferenceSchema).max(100),
		queueRemoved: z.array(GameDiagnosticQueueReferenceSchema).max(100),
		defaultProductionsChanged: z.array(GameDiagnosticDefaultProductionChangeSchema).max(100),
		deliveries: z.array(GameDiagnosticDeliverySchema).max(100),
		truncated: z.boolean(),
	})
	.strict();

export type GameDiagnosticHistoryEntrySchema = typeof GameDiagnosticHistoryEntrySchema;

export namespace GameDiagnosticHistoryEntrySchema {
	export type Type = z.infer<GameDiagnosticHistoryEntrySchema>;
}
