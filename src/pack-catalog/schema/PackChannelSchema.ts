import { z } from "zod";
import { SerakkiVersionSchema } from "~/application-version/schema/SerakkiVersionSchema";

/** A channel describes its meaning; storage contents own which packs exist. */
export const PackChannelSchema = z.strictObject({
	serakki: SerakkiVersionSchema,
	channel: z.enum([
		"premium",
		"public",
		"community",
	]),
});

export type PackChannelSchema = typeof PackChannelSchema;
export namespace PackChannelSchema {
	export type Type = z.infer<PackChannelSchema>;
}
