import { z } from "zod";

import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { VersionPartsSchema } from "~/game-version/schema/VersionPartsSchema";
import { ProjectResourceSchema } from "~/project-authoring/schema/ProjectResourceSchema";
import { WebsiteImagesSchema } from "./WebsiteImagesSchema";

/** Web placement references accompany canonical compiled gameplay and published resource bytes. */
export const WebsitePlaygroundSchema = z
	.object({
		images: WebsiteImagesSchema,
		config: GameConfigSchema,
		version: VersionPartsSchema,
		projectRevision: z.number().int().nonnegative(),
		resources: z.array(
			ProjectResourceSchema.extend({
				url: z.string().min(1),
				renditions: z.array(
					z
						.object({
							width: z.number().int().positive(),
							url: z.string().min(1),
						})
						.strict(),
				),
			}),
		),
	})
	.strict();

export type WebsitePlaygroundSchema = typeof WebsitePlaygroundSchema;
export namespace WebsitePlaygroundSchema {
	export type Type = z.infer<WebsitePlaygroundSchema>;
}
