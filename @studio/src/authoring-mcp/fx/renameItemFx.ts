import type { ProjectPayloadSchema } from "~studio/project-authoring/schema/ProjectPayloadSchema";
import { createItemMutationResultFn } from "~studio/authoring-mcp/fn/createItemMutationResultFn";
import { Effect } from "effect";

import type { ProjectRepository } from "~studio/project-authoring/service/ProjectRepository";
import { notifyProjectChangedFx } from "~studio/authoring-mcp/fx/notifyProjectChangedFx";

/** Changes the title of one immutable item definition. */
export const renameItemFx = Effect.fn("renameItemFx")(function* ({
	itemUid,
	title,
	notifyProjectChangedFn,
	project,
	repository,
}: {
	readonly itemUid: number;
	readonly title: string;
	readonly notifyProjectChangedFn: (projectId: string) => void;
	readonly project: ProjectPayloadSchema.Type;
	readonly repository: ProjectRepository.Service;
}) {
	const original = project.config.itemById.get(itemUid);
	if (original === undefined)
		return yield* Effect.fail(new Error(`Item ${itemUid} does not exist.`));
	yield* repository.upsertItemFx({
		item: {
			...original,
			title,
		},
		expectedRevision: project.revision,
		projectId: project.projectId,
	});
	yield* notifyProjectChangedFx(notifyProjectChangedFn, project.projectId);
	return createItemMutationResultFn({
		itemUids: [
			itemUid,
		],
		text: [
			"Renamed item.",
			`UID: ${itemUid}`,
			`Title: ${title}`,
		].join("\n"),
	});
});
