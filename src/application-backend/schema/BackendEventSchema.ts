import { z } from "zod";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { EditorMcpOverviewSchema } from "~/authoring-mcp/schema/EditorMcpOverviewSchema";
import { EditorMcpRequestSchema } from "~/authoring-mcp/schema/EditorMcpRequestSchema";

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
			projectId: IdSchema,
		})
		.strict(),
	z
		.object({
			type: z.literal("optimization-progress"),
			projectId: IdSchema,
			expectedRevision: z.number().int().nonnegative(),
			progress: z
				.object({
					completedResourceCount: z.number().int().nonnegative(),
					phase: z.enum([
						"optimizing",
						"saving",
					]),
					totalResourceCount: z.number().int().nonnegative(),
				})
				.strict(),
		})
		.strict(),
	z
		.object({
			type: z.literal("mcp-overview-changed"),
			overview: EditorMcpOverviewSchema,
		})
		.strict(),
	z
		.object({
			type: z.literal("mcp-request"),
			request: EditorMcpRequestSchema,
		})
		.strict(),
	z
		.object({
			type: z.literal("mcp-cancel"),
			id: IdSchema,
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
