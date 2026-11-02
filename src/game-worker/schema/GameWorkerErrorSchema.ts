import { z } from "zod";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { NonNegativeIntegerSchema } from "~/game-value/schema/NonNegativeIntegerSchema";

/** Finite process-boundary failures; message and domainTag are diagnostic, never dispatch keys. */
export const GameWorkerErrorSchema = z
	.object({
		code: z.enum([
			"protocol-mismatch",
			"invalid-message",
			"duplicate-request",
			"too-many-requests",
			"not-active",
			"closing",
			"frozen",
			"retired-view",
			"cancelled",
			"unsupported-operation",
			"stale-reference",
			"owner-unavailable",
			"control-unavailable",
			"queue-full",
			"input-closed",
			"input-empty",
			"cheats-disabled",
			"admission-rejected",
			"interaction-busy",
			"interaction-retired",
			"save-failed",
			"invalid-runtime",
			"projection-failed",
			"presentation-failed",
			"internal-failure",
			"outcome-unknown",
		]),
		message: z.string().max(8192),
		itemId: IdSchema.optional(),
		executionUid: IdSchema.optional(),
		inputIndex: NonNegativeIntegerSchema.optional(),
		domainTag: z.string().max(256).optional(),
		diagnosticId: IdSchema.optional(),
	})
	.strict()
	.meta({
		id: "GameWorkerErrorSchema",
	});
export type GameWorkerErrorSchema = typeof GameWorkerErrorSchema;
export namespace GameWorkerErrorSchema {
	export type Type = z.infer<GameWorkerErrorSchema>;
}
