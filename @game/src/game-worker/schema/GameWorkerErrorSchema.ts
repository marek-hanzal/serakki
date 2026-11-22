import { RuntimeIdSchema } from "~/runtime-identity/schema/RuntimeIdSchema";
import { z } from "zod";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { OpaqueIdSchema } from "~/game-value/schema/OpaqueIdSchema";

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
			"outside-active-space",
			"owner-unavailable",
			"control-unavailable",
			"admission-rejected",
			"interaction-busy",
			"interaction-retired",
			"save-failed",
			"saved-state-rejected",
			"invalid-runtime",
			"projection-failed",
			"presentation-failed",
			"internal-failure",
			"outcome-unknown",
		]),
		message: z.string().max(8192),
		itemId: RuntimeIdSchema.optional(),
		productionUid: IdSchema.optional(),
		domainTag: z.string().max(256).optional(),
		diagnosticId: OpaqueIdSchema.optional(),
	})
	.strict()
	.meta({
		id: "GameWorkerErrorSchema",
	});
export type GameWorkerErrorSchema = typeof GameWorkerErrorSchema;
export namespace GameWorkerErrorSchema {
	export type Type = z.infer<GameWorkerErrorSchema>;
}
