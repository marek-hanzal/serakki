import { Effect } from "effect";

import type { GameConfig } from "~/game-config/type/GameConfig";
import { readGameResourceUsagesFn } from "~/game-config-resource/fn/readGameResourceUsagesFn";
import { ProjectRepositoryError } from "~/project-authoring/error/ProjectRepositoryError";
import { equalProjectValueFn } from "~/project-authoring/fn/equalProjectValueFn";
import type { Project } from "~/project-authoring/type/Project";

/** Admit changed Items against the resource inventory held by the repository write guard. */
export const assertItemResourceReferencesFx = Effect.fn("assertItemResourceReferencesFx")(
	function* (config: GameConfig, previous: Project, operation: "upsert-item" | "replace-config") {
		const changedItemUids = new Set(
			Array.from(config.itemById)
				.filter(
					([uid, item]) => !equalProjectValueFn(previous.config.itemById.get(uid), item),
				)
				.map(([uid]) => uid),
		);
		const resourceByUid = new Map(
			previous.resources.map((resource) => [
				resource.uid,
				resource,
			]),
		);
		for (const usage of readGameResourceUsagesFn(config)) {
			if (usage.owner !== "item" || !changedItemUids.has(usage.ownerId)) continue;
			const resource = resourceByUid.get(usage.resourceUid);
			if (resource?.type === usage.resourceType) continue;
			return yield* Effect.fail(
				new ProjectRepositoryError({
					operation,
					message: `${usage.path.join(".")}: resource ${usage.resourceUid} must be ${usage.resourceType}, ${resource === undefined ? "but does not exist in the project" : `but its type is ${resource.type}`}. Item was not saved.`,
				}),
			);
		}
	},
);
