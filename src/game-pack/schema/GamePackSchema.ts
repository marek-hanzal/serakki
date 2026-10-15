import { z } from "zod";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { ProjectResourceSchema } from "~/project-authoring/schema/ProjectResourceSchema";

/** One immutable hosted game release; media bodies live at independently addressed URLs. */
export const GamePackSchema = z
	.strictObject({
		projectId: IdSchema,
		version: z.string().min(1),
		serakki: z.string().min(1),
		projectRevision: z.number().int().nonnegative(),
		config: GameConfigSchema,
		resources: z.array(
			ProjectResourceSchema.extend({
				url: z.url(),
			}),
		),
	})
	.superRefine((pack, context) => {
		if (pack.projectId !== pack.config.meta.id)
			context.addIssue({
				code: "custom",
				message: "Pack identity must match its config.",
				path: [
					"projectId",
				],
			});
		if (new Set(pack.resources.map(({ uid }) => uid)).size !== pack.resources.length)
			context.addIssue({
				code: "custom",
				message: "Pack resource identities must be unique.",
				path: [
					"resources",
				],
			});
	});

export type GamePackSchema = typeof GamePackSchema;
export namespace GamePackSchema {
	export type Type = z.infer<GamePackSchema>;
}
