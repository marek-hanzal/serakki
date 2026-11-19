import { z } from "zod";

import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { GameProjectManifestSchema } from "~studio/game-config-source/schema/GameProjectManifestSchema";
import { ResourceMetadataSchema } from "~/game-config-resource/schema/ResourceMetadataSchema";
import { ResourceTypeSchema } from "~/game-config-resource/schema/ResourceTypeSchema";
import { IdKeySchema } from "~/game-value/schema/IdKeySchema";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { readProjectOwnedUidsFn } from "~studio/game-config-source/fn/readProjectOwnedUidsFn";
import { VersionPartsSchema } from "~studio/game-version/schema/VersionPartsSchema";
import { NoteFileSchema } from "~studio/project-note/schema/NoteFileSchema";

/** The complete portable authoring snapshot; media bodies remain separate files. */
export const ProjectSchema = GameProjectManifestSchema.extend({
	version: VersionPartsSchema,
	config: GameConfigSchema,
	resources: z
		.array(
			ResourceMetadataSchema.extend({
				uid: IdSchema,
				type: ResourceTypeSchema,
			}),
		)
		.refine(
			(resources) => new Set(resources.map(({ uid }) => uid)).size === resources.length,
			"Resource UIDs must be unique.",
		)
		.describe(
			"Inventory of the project’s typed media files and their metadata. Resource roles in config reference entries by UID.",
		),
	notes: z.record(IdKeySchema, NoteFileSchema),
})
	.strict()
	.superRefine((project, context) => {
		const uids = readProjectOwnedUidsFn(
			project.config,
			project.resources.map(({ uid }) => uid),
			Object.keys(project.notes).map((key) => IdKeySchema.parse(key)),
		);
		if (new Set(uids).size !== uids.length)
			context.addIssue({
				code: "custom",
				message: "Owned UIDs must be globally unique in the project.",
			});
	})
	.meta({
		$id: "urn:serakki:schema:project",
		title: "Serakki project authoring schema",
		description:
			"One complete authoring project with config, Notes and typed resource metadata.",
	});

export type ProjectSchema = typeof ProjectSchema;

export namespace ProjectSchema {
	export type Type = z.infer<ProjectSchema>;
}
