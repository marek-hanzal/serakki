import { z } from "zod";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { GameRuntimeEnumSchema } from "~/game-config/schema/GameRuntimeEnumSchema";

const descriptorSchema = z.strictObject({
	packageId: IdSchema,
	filename: z.string(),
	source: z.enum([
		"bundled",
		"user",
	]),
	isDefault: z.boolean().optional(),
	overridesBundled: z.boolean(),
	contentHash: z.string().regex(/^[a-f0-9]{64}$/),
	title: z.string(),
	runtime: GameRuntimeEnumSchema,
	iconUrl: z.url().optional(),
	version: z.string().min(1),
	serakki: z.string().min(1),
	projectRevision: z.number().int().nonnegative(),
});

/** Build-produced completed-game catalog; media bodies remain outside the API bundle. */
export const HostedPublicationSchema = z
	.strictObject({
		games: z.array(
			z.strictObject({
				descriptor: descriptorSchema,
				packUrl: z.url(),
			}),
		),
	})
	.superRefine((publication, context) => {
		const gameIds = new Set<string>();
		for (const [index, game] of publication.games.entries()) {
			if (gameIds.has(game.descriptor.packageId))
				context.addIssue({
					code: "custom",
					message: "Published game identities must be unique.",
					path: [
						"games",
						index,
					],
				});
			gameIds.add(game.descriptor.packageId);
		}
	});

export type HostedPublicationSchema = typeof HostedPublicationSchema;
export namespace HostedPublicationSchema {
	export type Type = z.infer<HostedPublicationSchema>;
}
