import { z } from "zod";
import { GamePackSchema } from "~/game-pack/schema/GamePackSchema";
import { WebsiteImagesSchema } from "./WebsiteImagesSchema";

/** SSR uses the exact manifest metadata; interactive surfaces admit its immutable publication. */
export const WebsitePlaygroundSchema = GamePackSchema.safeExtend({
	images: WebsiteImagesSchema,
	packUrl: z.url(),
	packHash: z.string().regex(/^[a-f0-9]{64}$/),
}).strict();

export type WebsitePlaygroundSchema = typeof WebsitePlaygroundSchema;
export namespace WebsitePlaygroundSchema {
	export type Type = z.infer<WebsitePlaygroundSchema>;
}
