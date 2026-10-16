import { z } from "zod";
import { IdSchema } from "~/game-value/schema/IdSchema";

// Neon owns additional envelope/user fields; only signed mail claims cross this boundary.
export const NeonAuthMailSchema = z
	.object({
		event_id: IdSchema,
		event_type: z.literal("send.magic_link"),
		timestamp: z.iso.datetime(),
		user: z
			.object({
				email: z.email(),
			})
			.strip(),
		event_data: z
			.object({
				link_type: z.literal("sign-in"),
				link_url: z.url(),
				expires_at: z.iso.datetime(),
			})
			.strip(),
	})
	.strip();
export type NeonAuthMailSchema = typeof NeonAuthMailSchema;
export namespace NeonAuthMailSchema {
	export type Type = z.infer<NeonAuthMailSchema>;
}
