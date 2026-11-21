import { OpaqueIdSchema } from "~/game-value/schema/OpaqueIdSchema";
import { z } from "zod";
import { BackendEventSchema } from "~/client/schema/BackendEventSchema";
import { StudioCommandRequestSchema } from "~studio/studio-command/schema/StudioCommandRequestSchema";

/** Notifications and commands target one connected client; none are replayed mutations. */
export const StudioEventSchema = z.discriminatedUnion("type", [
	...BackendEventSchema.options,
	z
		.object({
			type: z.literal("project-changed"),
			projectId: OpaqueIdSchema,
		})
		.strict(),
	z
		.object({
			type: z.literal("studio-request"),
			request: StudioCommandRequestSchema,
		})
		.strict(),
	z
		.object({
			type: z.literal("studio-cancel"),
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

export type StudioEventSchema = typeof StudioEventSchema;
export namespace StudioEventSchema {
	export type Type = z.infer<StudioEventSchema>;
}
