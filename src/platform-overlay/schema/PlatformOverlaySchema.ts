import { z } from "zod";
import { IdSchema } from "~/game-value/schema/IdSchema";

export const PlatformOverlaySchema = z.discriminatedUnion("type", [
	z.strictObject({
		type: z.literal("absent"),
	}),
	z.strictObject({
		type: z.literal("unavailable"),
		provider: IdSchema,
		message: z.string(),
	}),
	z.strictObject({
		type: z.literal("ready"),
		provider: IdSchema,
	}),
]);
export type PlatformOverlaySchema = typeof PlatformOverlaySchema;
export namespace PlatformOverlaySchema {
	export type Type = z.infer<PlatformOverlaySchema>;
}
