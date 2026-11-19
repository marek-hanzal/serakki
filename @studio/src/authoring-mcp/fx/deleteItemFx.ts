import type { ProjectPayloadSchema } from "~studio/project-authoring/schema/ProjectPayloadSchema";
import { createItemMutationResultFn } from "~studio/authoring-mcp/fn/createItemMutationResultFn";
import { Effect } from "effect";

import type { ProjectRepository } from "~studio/project-authoring/service/ProjectRepository";
import { notifyProjectChangedFx } from "~studio/authoring-mcp/fx/notifyProjectChangedFx";
import { readItemDeleteImpactFx } from "~studio/authoring-mcp/fx/readItemDeleteImpactFx";

/** Deletes one item against the exact publication previously inspected by the caller. */
export const deleteItemFx = Effect.fn("deleteItemFx")(function* ({
	force,
	itemUid,
	notifyProjectChangedFn,
	project,
	repository,
}: {
	readonly force: boolean;
	readonly itemUid: number;
	readonly notifyProjectChangedFn: (projectId: string) => void;
	readonly project: ProjectPayloadSchema.Type;
	readonly repository: ProjectRepository.Service;
}) {
	const { blockers, item } = yield* readItemDeleteImpactFx(project, itemUid);
	yield* repository.deleteItemFx({
		expectedRevision: project.revision,
		force,
		itemUid: item.uid,
		projectId: project.projectId,
	});
	yield* notifyProjectChangedFx(notifyProjectChangedFn, project.projectId);
	return createItemMutationResultFn({
		itemUids: [
			item.uid,
		],
		text: [
			"Deleted item.",
			`UID: ${item.uid}`,
			`Mode: ${force ? "force" : "safe"}`,
			`References removed: ${force ? blockers.length : 0}`,
		].join("\n"),
	});
});
