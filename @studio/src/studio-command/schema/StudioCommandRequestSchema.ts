import { OpaqueIdSchema } from "~/game-value/schema/OpaqueIdSchema";
import { z } from "zod";

import { BoardCommandSchema } from "~studio/studio-command/schema/BoardCommandSchema";

/** Correlated native requests to the exact renderer owning the open Studio project. */
export const StudioCommandRequestSchema = z
	.discriminatedUnion("kind", [
		z
			.object({
				id: OpaqueIdSchema,
				projectId: OpaqueIdSchema,
				kind: z.literal("board"),
				commands: BoardCommandSchema.shape.commands,
			})
			.strict(),
		z
			.object({
				id: OpaqueIdSchema,
				projectId: OpaqueIdSchema,
				kind: z.literal("refresh"),
			})
			.strict(),
	])
	.meta({
		$id: "urn:serakki:schema:studio-request",
	});

export type StudioCommandRequestSchema = typeof StudioCommandRequestSchema;
export namespace StudioCommandRequestSchema {
	export type Type = z.infer<StudioCommandRequestSchema>;
}
