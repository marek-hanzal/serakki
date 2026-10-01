import { serializeGameConfigFn } from "~/game-config/fn/serializeGameConfigFn";
import type { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import type { Project } from "~/project-authoring/type/Project";
import {
	ProjectAvatarKeys,
	type ProjectFormSchema,
} from "~/project-authoring/schema/ProjectFormSchema";

/** Projects the Editor's complete form values into one canonical project config. */
export const createProjectConfigFn = (
	project: Pick<Project, "config">,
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
			runtime: value.runtime,
			introduction: value.introduction.trim().length > 0 ? value.introduction : undefined,
			board: value.board,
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
		templates: value.templates,
	};
};
