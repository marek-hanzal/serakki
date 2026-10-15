import { z } from "zod";
import { PackChannelSchema } from "./PackChannelSchema";
import { GameRuntimeEnumSchema } from "~/game-config/schema/GameRuntimeEnumSchema";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { VersionSchema } from "~/game-version/schema/VersionSchema";

const hashSchema = z.string().regex(/^[a-f0-9]{64}$/);

/** Read projection of current manifests discovered directly in one channel's storage. */
export const PackCatalogSchema = z
	.strictObject({
		url: z.url(),
		channel: PackChannelSchema.shape.channel,
		games: z.array(
			z.strictObject({
				projectId: IdSchema.refine(
					(id) =>
						![
							"catalog",
							"site",
							"publication-receipts",
						].includes(id),
					"This namespace is reserved for channel metadata.",
				),
				title: z.string().min(1),
				runtime: GameRuntimeEnumSchema,
				version: VersionSchema,
				hash: hashSchema,
				packUrl: z.url(),
				coverUrl: z.url().optional(),
			}),
		),
	})
	.superRefine((catalog, context) => {
		const ids = new Set<string>();
		for (const [index, game] of catalog.games.entries()) {
			if (ids.has(game.projectId))
				context.addIssue({
					code: "custom",
					message: "Catalog project identities must be unique within their channel.",
					path: [
						"games",
						index,
						"projectId",
					],
				});
			ids.add(game.projectId);
		}
	});

export type PackCatalogSchema = typeof PackCatalogSchema;
export namespace PackCatalogSchema {
	export type Type = z.infer<PackCatalogSchema>;
}
