import { z } from "zod";

import { DiagnosticValueSchema } from "~/application-diagnostics/schema/DiagnosticValueSchema";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { GameDiagnosticHistoryEntrySchema } from "~/game-incident/schema/GameDiagnosticHistorySchema";
import { GameDiagnosticItemReferenceSchema } from "~/game-incident/schema/GameDiagnosticReferenceSchema";

/** Exact LogTape JSON-lines record emitted by Serakki's process diagnostic sink. */
export const GameDiagnosticLogRecordSchema = z
	.object({
		"@timestamp": z.iso.datetime(),
		level: z.enum([
			"DEBUG",
			"INFO",
			"WARNING",
			"ERROR",
			"FATAL",
		]),
		message: z.string().min(1),
		logger: z.string().min(1),
		properties: z.record(z.string(), DiagnosticValueSchema),
	})
	.strict();

export type GameDiagnosticLogRecordSchema = typeof GameDiagnosticLogRecordSchema;

export namespace GameDiagnosticLogRecordSchema {
	export type Type = z.infer<GameDiagnosticLogRecordSchema>;
}

const sessionStartedSchema = z.object({
	applicationVersion: z.string().min(1),
	restored: z.boolean(),
	startedAt: z.iso.datetime(),
});

export const GameDiagnosticSessionStartedDataSchema = z.union([
	sessionStartedSchema
		.extend({
			packageId: IdSchema,
			contentHash: z.string().min(1),
			serakki: z.string().min(1),
			gameVersion: z.string().min(1),
		})
		.strict(),
	sessionStartedSchema
		.extend({
			projectId: IdSchema,
			projectRevision: z.number().int().nonnegative(),
		})
		.strict(),
]);

export type GameDiagnosticSessionStartedDataSchema = typeof GameDiagnosticSessionStartedDataSchema;

export namespace GameDiagnosticSessionStartedDataSchema {
	export type Type = z.infer<GameDiagnosticSessionStartedDataSchema>;
}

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

export const GameDiagnosticSessionFailedDataSchema = z
	.object({
		source: z.string().min(1),
		error: DiagnosticValueSchema,
		errorTruncated: z.boolean(),
		sequence: z.number().int().nonnegative(),
		lastCommitted: DiagnosticValueSchema,
		lastCommittedTruncated: z.boolean(),
		relatedItems: z.array(GameDiagnosticItemReferenceSchema).max(100),
		relatedItemsTruncated: z.boolean(),
	})
	.strict();

export type GameDiagnosticSessionFailedDataSchema = typeof GameDiagnosticSessionFailedDataSchema;

export namespace GameDiagnosticSessionFailedDataSchema {
	export type Type = z.infer<GameDiagnosticSessionFailedDataSchema>;
}
