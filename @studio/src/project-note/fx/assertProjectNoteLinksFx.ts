import type { ProjectPayloadSchema } from "~studio/project-authoring/schema/ProjectPayloadSchema";
import { Effect } from "effect";

import { ProjectRepositoryError } from "~studio/project-authoring/error/ProjectRepositoryError";

/** Note links must resolve against the exact project being written. */
export const assertProjectNoteLinksFx = (
	project: Pick<ProjectPayloadSchema.Type, "config" | "resources">,
	itemUids: ReadonlyArray<number>,
	resourceUids: ReadonlyArray<number>,
	operation: "create-note" | "update-note",
) => {
	const existingItemUids = new Set(
		Array.from(project.config.itemById.values()).map((item) => item.uid),
	);
	const missingItemUids = itemUids.filter((uid) => !existingItemUids.has(uid));
	if (missingItemUids.length > 0)
		return Effect.fail(
			new ProjectRepositoryError({
				operation,
				message: `Linked item UIDs do not exist in the open project: ${missingItemUids.join(", ")}.`,
			}),
		);
	const existingResourceUids = new Set(
		project.resources
			.filter((resource) => resource.type !== "material")
			.map((resource) => resource.uid),
	);
	const missingResourceUids = resourceUids.filter((id) => !existingResourceUids.has(id));
	return missingResourceUids.length === 0
		? Effect.void
		: Effect.fail(
				new ProjectRepositoryError({
					operation,
					message: `Linked resource IDs do not exist in the open project: ${missingResourceUids.join(", ")}.`,
				}),
			);
};
