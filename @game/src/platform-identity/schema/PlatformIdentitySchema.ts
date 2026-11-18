import { z } from "zod";
import { OpaqueIdSchema } from "~/game-value/schema/OpaqueIdSchema";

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
			provider: OpaqueIdSchema,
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
			provider: OpaqueIdSchema,
			user: z
				.object({
					id: OpaqueIdSchema,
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
