import { z } from "zod";

/** Connection handshake and session retirement target one native client. */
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
]);

export type BackendEventSchema = typeof BackendEventSchema;
export namespace BackendEventSchema {
	export type Type = z.infer<BackendEventSchema>;
}
