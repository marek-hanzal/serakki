import type { ProjectPayloadSchema } from "~/project-authoring/schema/ProjectPayloadSchema";
import { Effect } from "effect";

import type { GameConfig } from "~/game-config/type/GameConfig";
import { readGameResourceUsagesFn } from "~/game-config-resource/fn/readGameResourceUsagesFn";
import { ProjectRepositoryError } from "~/project-authoring/error/ProjectRepositoryError";
import { equalProjectValueFn } from "~/project-authoring/fn/equalProjectValueFn";

/** Admit changed Items and root audio sections against the inventory held by the repository write guard. */
export const assertProjectResourceReferencesFx = Effect.fn("assertProjectResourceReferencesFx")(
	function* (
		config: GameConfig,
		previous: ProjectPayloadSchema.Type,
		operation: "upsert-item" | "replace-config",
	) {
		const changedItemUids = new Set(
			Array.from(config.itemById)
				.filter(
					([uid, item]) => !equalProjectValueFn(previous.config.itemById.get(uid), item),
				)
				.map(([uid]) => uid),
		);
		const musicChanged = !equalProjectValueFn(config.music, previous.config.music);
		const sfxChanged = !equalProjectValueFn(config.sfx, previous.config.sfx);
		const resourceByUid = new Map(
			previous.resources.map((resource) => [
				resource.uid,
				resource,
			]),
		);
		for (const usage of readGameResourceUsagesFn(config)) {
			const changed =
				usage.owner === "item"
					? changedItemUids.has(usage.ownerId)
					: (usage.resourceType === "music" && musicChanged) ||
						(usage.resourceType === "sfx" && sfxChanged);
			if (!changed) continue;
			const resource = resourceByUid.get(usage.resourceUid);
			if (resource?.type === usage.resourceType) continue;
			return yield* Effect.fail(
				new ProjectRepositoryError({
					operation,
					message: `${usage.path.join(".")}: resource ${usage.resourceUid} must be ${usage.resourceType}, ${resource === undefined ? "but does not exist in the project" : `but its type is ${resource.type}`}. Project was not saved.`,
				}),
			);
		}
	},
);
