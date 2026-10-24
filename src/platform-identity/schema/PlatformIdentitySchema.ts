import { z } from "zod";
import { IdSchema } from "~/game-value/schema/IdSchema";

/** Storefront identity is descriptive and grants no Serakki account or game access. */
export const PlatformIdentitySchema = z.discriminatedUnion("type", [
	z
		.object({
			type: z.literal("absent"),
		})
		.strict(),
	z
		.object({
			type: z.literal("unavailable"),
			provider: IdSchema,
			reason: z.enum([
				"unsupported",
				"initialization",
				"disconnected",
				"closed",
			]),
			message: z.string(),
		})
		.strict(),
	z
		.object({
			type: z.literal("ready"),
			provider: IdSchema,
			user: z
				.object({
					id: IdSchema,
					name: z.string(),
				})
				.strict(),
		})
		.strict(),
]);

export type PlatformIdentitySchema = typeof PlatformIdentitySchema;

export namespace PlatformIdentitySchema {
	export type Type = z.infer<PlatformIdentitySchema>;
}
