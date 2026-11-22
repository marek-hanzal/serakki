import type { ProjectPayloadSchema } from "~studio/project-authoring/schema/ProjectPayloadSchema";
import { serializeGameConfigFn } from "~/game-config/fn/serializeGameConfigFn";
import type { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";

import { type ProjectFormSchema } from "~studio/project-authoring/schema/ProjectFormSchema";
import { readSpaceSaveBoardFn } from "~studio/space-authoring/fn/readSpaceSaveBoardFn";
import { readProjectIntroductionFn } from "~studio/project-authoring/fn/readProjectIntroductionFn";

/** Projects the Studio's complete form values into one canonical project config. */
export const createProjectConfigFn = (
	project: Pick<ProjectPayloadSchema.Type, "config">,
	value: ProjectFormSchema.Type,
): GameConfigSchema.Type => ({
	...serializeGameConfigFn(project.config),
	meta: {
		...project.config.meta,
		title: value.title,
		introduction: readProjectIntroductionFn(value.introduction),
		defaultSpaceSize: value.defaultSpaceSize,
	},
	resources: {
		hero: value.hero,
		...(value.icon === 0
			? {}
			: {
					icon: value.icon,
				}),
	},
	start: value.start,
	// Prune after the field delta has merged so an unchanged Board keeps concurrent placements.
	spaces: value.spaces.map((space) => ({
		...space,
		board: readSpaceSaveBoardFn(space),
	})),
});
