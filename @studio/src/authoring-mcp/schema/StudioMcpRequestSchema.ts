import { OpaqueIdSchema } from "~/game-value/schema/OpaqueIdSchema";
import { z } from "zod";

import { BoardCommandSchema } from "~studio/authoring-mcp/schema/BoardCommandSchema";

/** Correlated native requests to the exact renderer owning the open Studio project. */
export const StudioMcpRequestSchema = z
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
		$id: "urn:serakki:schema:mcp:studio-request",
	});

export type StudioMcpRequestSchema = typeof StudioMcpRequestSchema;
export namespace StudioMcpRequestSchema {
	export type Type = z.infer<StudioMcpRequestSchema>;
}
