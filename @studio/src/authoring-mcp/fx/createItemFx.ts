import { readProjectOwnedUidsFn } from "~studio/game-config-source/fn/readProjectOwnedUidsFn";
import { readItemLineEntriesFn } from "~/game-config-validation/fn/readItemLineEntriesFn";
import type { ProjectPayloadSchema } from "~studio/project-authoring/schema/ProjectPayloadSchema";
import { createItemMutationResultFn } from "~studio/authoring-mcp/fn/createItemMutationResultFn";
import { allocateProjectUidFx } from "~studio/project-authoring/fx/allocateProjectUidFx";
import { Effect } from "effect";

import { createDraftFn } from "~studio/item-authoring/fn/createDraftFn";
import { saveWithRepositoryFx } from "~studio/item-authoring/fx/saveWithRepositoryFx";
import type { CreateItemInputSchema } from "~studio/authoring-mcp/schema/CreateItemInputSchema";
import { notifyProjectChangedFx } from "~studio/authoring-mcp/fx/notifyProjectChangedFx";

/** Creates one item from the same draft and persistence path as the Studio UI. */
export const createItemFx = Effect.fn("createItemFx")(function* ({
	input,
	notifyProjectChangedFn,
	project,
}: {
	readonly input: CreateItemInputSchema.Type;
	readonly notifyProjectChangedFn: (projectId: string) => void;
	readonly project: ProjectPayloadSchema.Type;
}) {
	const draft = createDraftFn({
		materialUid: project.config.materials[0]?.uid,
		uid: yield* allocateProjectUidFx(
			new Set(
				readProjectOwnedUidsFn(
					project.config,
					project.resources.map(({ uid }) => uid),
				),
			),
		),
	});
	const { token: _token, ...fields } = input;
	const { item } = yield* saveWithRepositoryFx({
		createOnly: true,
		config: project.config,
		expectedRevision: project.revision,
		item: {
			...draft,
			...fields,
		},
		projectId: project.projectId,
	});
	yield* notifyProjectChangedFx(notifyProjectChangedFn, project.projectId);
	return createItemMutationResultFn({
		itemUids: [
			item.uid,
		],
		lineUids: readItemLineEntriesFn({
			item,
			itemUid: item.uid,
		}).map(({ line }) => line.uid),
		text: [
			"Created item.",
			`UID: ${item.uid}`,
		].join("\n"),
	});
});
