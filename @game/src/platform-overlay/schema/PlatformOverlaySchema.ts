import { z } from "zod";
import { OpaqueIdSchema } from "~/game-value/schema/OpaqueIdSchema";

export const PlatformOverlaySchema = z.discriminatedUnion("type", [
	z.strictObject({
		type: z.literal("absent"),
	}),
	z.strictObject({
		type: z.literal("unavailable"),
		provider: OpaqueIdSchema,
		message: z.string(),
	}),
	z.strictObject({
		type: z.literal("ready"),
		provider: OpaqueIdSchema,
	}),
]);
export type PlatformOverlaySchema = typeof PlatformOverlaySchema;
export namespace PlatformOverlaySchema {
	export type Type = z.infer<PlatformOverlaySchema>;
}
