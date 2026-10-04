import { z } from "zod";

import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { VersionPartsSchema } from "~/game-version/schema/VersionPartsSchema";
import { ProjectResourceSchema } from "~/project-authoring/schema/ProjectResourceSchema";
import { WebsiteBindingsSchema } from "./WebsiteBindingsSchema";

/** Web placement references accompany canonical compiled gameplay and published resource bytes. */
export const WebsitePlaygroundSchema = WebsiteBindingsSchema.extend({
	config: GameConfigSchema,
	version: VersionPartsSchema,
	projectRevision: z.number().int().nonnegative(),
	resources: z.array(
		ProjectResourceSchema.extend({
			url: z.string().min(1),
		}),
	),
}).strict();

export type WebsitePlaygroundSchema = typeof WebsitePlaygroundSchema;
export namespace WebsitePlaygroundSchema {
	export type Type = z.infer<WebsitePlaygroundSchema>;
}
