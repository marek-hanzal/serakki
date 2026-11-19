import { z } from "zod";
import { CompiledGameConfigSchema } from "~/game-config/schema/CompiledGameConfigSchema";
import { OpaqueIdSchema } from "~/game-value/schema/OpaqueIdSchema";
import { ResourceProjectionSchema } from "~/game-config-resource/schema/ResourceProjectionSchema";
import { SerakkiVersionSchema } from "~/application-version/schema/SerakkiVersionSchema";
import { VersionSchema } from "~/game-version/schema/VersionSchema";

/** Compiled game configuration shared by native readers and public demos; delivery owns locations. */
export const GamePackSchema = z
	.strictObject({
		projectId: OpaqueIdSchema,
		version: VersionSchema,
		serakki: SerakkiVersionSchema,
		projectRevision: z.number().int().nonnegative(),
		config: CompiledGameConfigSchema,
		resources: z
			.array(
				ResourceProjectionSchema.extend({
					version: z.string().regex(/^[a-f0-9]{64}$/),
				}),
			)
			.describe(
				"Inventory of the compiled pack’s media files, including their content versions.",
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
