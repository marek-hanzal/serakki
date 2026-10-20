import type { ProjectPayloadSchema } from "~/project-authoring/schema/ProjectPayloadSchema";
import { createItemMutationResultFn } from "~/authoring-mcp/fn/createItemMutationResultFn";
import { Effect } from "effect";

import type { ProjectRepository } from "~/project-authoring/service/ProjectRepository";
import { notifyProjectChangedFx } from "~/authoring-mcp/fx/notifyProjectChangedFx";

/** Changes the title of one immutable item definition. */
export const renameItemFx = Effect.fn("renameItemFx")(function* ({
	itemUid,
	title,
	notifyProjectChangedFn,
	project,
	repository,
	revision,
}: {
	readonly itemUid: string;
	readonly title: string;
	readonly notifyProjectChangedFn: (projectId: string) => void;
	readonly project: ProjectPayloadSchema.Type;
	readonly repository: ProjectRepository.Service;
	readonly revision?: number;
}) {
	if (revision !== undefined && revision !== project.revision)
		return yield* Effect.fail(
			new Error(
				`Revision ${revision} is stale; the open project is at revision ${project.revision}. Read item_read (format json) again before renaming the item.`,
			),
		);
	const original = project.config.itemById.get(itemUid);
	if (original === undefined)
		return yield* Effect.fail(new Error(`Item ${itemUid} does not exist.`));
	const commit = yield* repository.upsertItemFx({
		item: {
			...original,
			title,
		},
		expectedRevision: revision ?? project.revision,
		projectId: project.projectId,
	});
	yield* notifyProjectChangedFx(notifyProjectChangedFn, project.projectId);
	return createItemMutationResultFn({
		revision: commit.revision,
		itemUids: [
			itemUid,
		],
		text: [
			"Renamed item.",
			`UID: ${itemUid}`,
			`Title: ${title}`,
			`Revision: ${commit.revision}`,
		].join("\n"),
	});
});
