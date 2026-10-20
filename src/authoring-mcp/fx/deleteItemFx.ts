import type { ProjectPayloadSchema } from "~/project-authoring/schema/ProjectPayloadSchema";
import { createItemMutationResultFn } from "~/authoring-mcp/fn/createItemMutationResultFn";
import { Effect } from "effect";

import type { ProjectRepository } from "~/project-authoring/service/ProjectRepository";
import { notifyProjectChangedFx } from "~/authoring-mcp/fx/notifyProjectChangedFx";
import { readItemDeleteImpactFx } from "~/authoring-mcp/fx/readItemDeleteImpactFx";

/** Deletes one item against the exact revision previously inspected by the caller. */
export const deleteItemFx = Effect.fn("deleteItemFx")(function* ({
	force,
	itemUid,
	notifyProjectChangedFn,
	project,
	repository,
	revision,
}: {
	readonly force: boolean;
	readonly itemUid: string;
	readonly notifyProjectChangedFn: (projectId: string) => void;
	readonly project: ProjectPayloadSchema.Type;
	readonly repository: ProjectRepository.Service;
	readonly revision: number;
}) {
	if (revision !== project.revision)
		return yield* Effect.fail(
			new Error(
				`Revision ${revision} is stale; the open project is at revision ${project.revision}. Read item_delete_impact again before deleting the item.`,
			),
		);
	const { blockers, item } = yield* readItemDeleteImpactFx(project, itemUid);
	const commit = yield* repository.deleteItemFx({
		expectedRevision: revision,
		force,
		itemUid: item.uid,
		projectId: project.projectId,
	});
	yield* notifyProjectChangedFx(notifyProjectChangedFn, project.projectId);
	return createItemMutationResultFn({
		revision: commit.revision,
		itemUids: [
			item.uid,
		],
		text: [
			"Deleted item.",
			`UID: ${item.uid}`,
			`Revision: ${commit.revision}`,
			`Mode: ${force ? "force" : "safe"}`,
			`References removed: ${force ? blockers.length : 0}`,
		].join("\n"),
	});
});
