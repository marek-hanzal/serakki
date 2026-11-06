import type { ProjectPayloadSchema } from "~/project-authoring/schema/ProjectPayloadSchema";
import { serializeGameConfigFn } from "~/game-config/fn/serializeGameConfigFn";
import type { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";

import { ProjectAvatarKeys } from "~/project-authoring/constant/ProjectAvatarKeys";
import { type ProjectFormSchema } from "~/project-authoring/schema/ProjectFormSchema";
import { readSpaceSaveBoardFn } from "~/space-authoring/fn/readSpaceSaveBoardFn";

/** Projects the Studio's complete form values into one canonical project config. */
export const createProjectConfigFn = (
	project: Pick<ProjectPayloadSchema.Type, "config">,
	value: ProjectFormSchema.Type,
): GameConfigSchema.Type => {
	const avatarResources = Object.fromEntries(
		ProjectAvatarKeys.flatMap((slot) => {
			const resourceUid = value.avatars[slot];
			return resourceUid === ""
				? []
				: [
						[
							slot,
							resourceUid,
						],
					];
		}),
	);
	return {
		...serializeGameConfigFn(project.config),
		meta: {
			...project.config.meta,
			title: value.title,
			introduction: value.introduction.trim().length > 0 ? value.introduction : undefined,
			defaultSpaceSize: value.defaultSpaceSize,
		},
		resources: {
			...avatarResources,
			hero: value.hero,
			...(value.icon === ""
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
	};
};
