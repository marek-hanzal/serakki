import { serializeGameConfigFn } from "~/game-config/fn/serializeGameConfigFn";
import type { GameConfig } from "~/game-config/type/GameConfig";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import type { ProjectRepository } from "~studio/project-authoring/service/ProjectRepository";

/** Whole-config replacement of an accepted project that adds or changes exactly one Item. */
export const replaceProjectItemFn = (
	project: {
		readonly projectId: string;
		readonly revision: number;
		readonly config: GameConfig;
	},
	item: ItemSchema.Type,
): ProjectRepository.ReplaceConfigProps => ({
	projectId: project.projectId,
	expectedRevision: project.revision,
	config: serializeGameConfigFn({
		...project.config,
		itemById: new Map(project.config.itemById).set(item.uid, item),
	}),
});
