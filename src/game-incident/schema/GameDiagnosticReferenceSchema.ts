import { z } from "zod";

import { DiagnosticValueSchema } from "~/application-diagnostics/schema/DiagnosticValueSchema";
import { IdSchema } from "~/game-value/schema/IdSchema";

export const GameDiagnosticItemDefinitionReferenceSchema = z
	.object({
		itemUid: IdSchema,
		title: z.string(),
	})
	.strict();

export type GameDiagnosticItemDefinitionReferenceSchema =
	typeof GameDiagnosticItemDefinitionReferenceSchema;

export namespace GameDiagnosticItemDefinitionReferenceSchema {
	export type Type = z.infer<GameDiagnosticItemDefinitionReferenceSchema>;
}

export const GameDiagnosticItemReferenceSchema = z
	.object({
		runtimeItemId: IdSchema.nullable(),
		definition: GameDiagnosticItemDefinitionReferenceSchema.nullable(),
	})
	.strict();

export type GameDiagnosticItemReferenceSchema = typeof GameDiagnosticItemReferenceSchema;

export namespace GameDiagnosticItemReferenceSchema {
	export type Type = z.infer<GameDiagnosticItemReferenceSchema>;
}

export const GameDiagnosticJobReferenceSchema = z
	.object({
		jobId: IdSchema,
		lineUid: IdSchema,
		owner: GameDiagnosticItemReferenceSchema,
	})
	.strict();

export type GameDiagnosticJobReferenceSchema = typeof GameDiagnosticJobReferenceSchema;

export namespace GameDiagnosticJobReferenceSchema {
	export type Type = z.infer<GameDiagnosticJobReferenceSchema>;
}

export const GameDiagnosticQueueReferenceSchema = z
	.object({
		requestId: IdSchema,
		lineUid: IdSchema,
		owner: GameDiagnosticItemReferenceSchema,
	})
	.strict();

export type GameDiagnosticQueueReferenceSchema = typeof GameDiagnosticQueueReferenceSchema;

export namespace GameDiagnosticQueueReferenceSchema {
	export type Type = z.infer<GameDiagnosticQueueReferenceSchema>;
}

export const GameDiagnosticEventSchema = z
	.object({
		type: z.string().min(1),
		details: DiagnosticValueSchema,
		relatedItems: z.array(GameDiagnosticItemReferenceSchema).max(100),
	})
	.strict();

export type GameDiagnosticEventSchema = typeof GameDiagnosticEventSchema;

export namespace GameDiagnosticEventSchema {
	export type Type = z.infer<GameDiagnosticEventSchema>;
}
