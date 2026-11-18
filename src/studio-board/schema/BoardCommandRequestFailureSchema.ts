import { OpaqueIdSchema } from "~/game-value/schema/OpaqueIdSchema";
import { z } from "zod";

/** A request failure never invents step settlement or confirms a sent cancellation. */
export const BoardCommandRequestFailureSchema = z
	.object({
		executionStatus: z.enum([
			"not_started",
			"unknown",
		]),
		code: z.enum([
			"admission",
			"timeout",
			"cancelled",
			"owner_changed",
			"transport",
			"invalid_response",
			"execution",
		]),
		message: z.string(),
		requestId: OpaqueIdSchema.optional(),
		cancellation: z.enum([
			"not_requested",
			"requested",
			"confirmed",
		]),
	})
	.strict()
	.meta({
		id: "BoardCommandRequestFailureSchema",
	});
export type BoardCommandRequestFailureSchema = typeof BoardCommandRequestFailureSchema;
export namespace BoardCommandRequestFailureSchema {
	export type Type = z.infer<BoardCommandRequestFailureSchema>;
}
