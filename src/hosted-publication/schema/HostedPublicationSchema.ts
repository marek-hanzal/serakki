import { z } from "zod";
import { GameDirectoryFileSchema } from "~/game-catalog/schema/GameDirectoryFileSchema";

/** Build-produced completed-game catalog; media bodies remain outside the API bundle. */
export const HostedPublicationSchema = z
	.strictObject({
		games: z.array(
			z.strictObject({
				descriptor: GameDirectoryFileSchema,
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
