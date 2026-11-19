import { z } from "zod";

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
