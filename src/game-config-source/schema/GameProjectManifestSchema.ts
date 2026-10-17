import { z } from "zod";

import { SerakkiVersionSchema } from "~/application-version/schema/SerakkiVersionSchema";

/** Writer provenance and revision shared by complete authoring snapshots. */
export const GameProjectManifestSchema = z
	.object({
		serakki: SerakkiVersionSchema,
		revision: z.number().int().nonnegative(),
	})
	.strict()
	.meta({
		id: "GameProjectManifestSchema",
		$id: "urn:serakki:schema:game-project-manifest",
		title: "Serakki game project manifest",
		description:
			"Writer provenance and revision fields; persisted snapshots use ProjectSchema.",
	});

export type GameProjectManifestSchema = typeof GameProjectManifestSchema;

export namespace GameProjectManifestSchema {
	export type Type = z.infer<GameProjectManifestSchema>;
}
