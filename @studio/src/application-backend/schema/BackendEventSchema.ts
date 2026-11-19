import { OpaqueIdSchema } from "~/game-value/schema/OpaqueIdSchema";
import { z } from "zod";
import { StudioMcpOverviewSchema } from "~studio/authoring-mcp/schema/StudioMcpOverviewSchema";
import { StudioMcpRequestSchema } from "~studio/authoring-mcp/schema/StudioMcpRequestSchema";

/** Notifications and commands target one connected client; none are replayed mutations. */
export const BackendEventSchema = z.discriminatedUnion("type", [
	z
		.object({
			type: z.literal("session-replaced"),
		})
		.strict(),
	z
		.object({
			type: z.literal("connected"),
			generation: z.uuid(),
		})
		.strict(),
	z
		.object({
			type: z.literal("project-changed"),
			projectId: OpaqueIdSchema,
		})
		.strict(),
	z
		.object({
			type: z.literal("mcp-overview-changed"),
			overview: StudioMcpOverviewSchema,
		})
		.strict(),
	z
		.object({
			type: z.literal("mcp-request"),
			request: StudioMcpRequestSchema,
		})
		.strict(),
	z
		.object({
			type: z.literal("mcp-cancel"),
			id: OpaqueIdSchema,
		})
		.strict(),
	z
		.object({
			type: z.literal("reconnected"),
		})
		.strict(),
	z
		.object({
			type: z.literal("disconnected"),
		})
		.strict(),
]);

export type BackendEventSchema = typeof BackendEventSchema;
export namespace BackendEventSchema {
	export type Type = z.infer<BackendEventSchema>;
}
