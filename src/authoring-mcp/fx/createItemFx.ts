import { readItemLineEntriesFn } from "~/game-config-validation/fn/readItemLineEntriesFn";
import type { ProjectPayloadSchema } from "~/project-authoring/schema/ProjectPayloadSchema";
import { createItemMutationResultFn } from "~/authoring-mcp/fn/createItemMutationResultFn";
import { RuntimeIdentityFx } from "~/runtime-identity/context/RuntimeIdentityFx";
import { Effect } from "effect";

import { createDraftFn } from "~/item-authoring/fn/createDraftFn";
import { saveWithRepositoryFx } from "~/item-authoring/fx/saveWithRepositoryFx";
import type { CreateItemInputSchema } from "~/authoring-mcp/schema/CreateItemInputSchema";
import { notifyProjectChangedFx } from "~/authoring-mcp/fx/notifyProjectChangedFx";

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
		materials: project.config.materials,
		uid: yield* yield* RuntimeIdentityFx,
	});
	const { commit, item } = yield* saveWithRepositoryFx({
		config: project.config,
		expectedRevision: project.revision,
		item: {
			...draft,
			...input,
		},
		projectId: project.projectId,
	});
	yield* notifyProjectChangedFx(notifyProjectChangedFn, project.projectId);
	return createItemMutationResultFn({
		revision: commit.revision,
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
			`Revision: ${commit.revision}`,
		].join("\n"),
	});
});
