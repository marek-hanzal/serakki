import type { ProjectPayloadSchema } from "~/project-authoring/schema/ProjectPayloadSchema";
import { createItemMutationResultFn } from "~/authoring-mcp/fn/createItemMutationResultFn";
import { createId } from "@paralleldrive/cuid2";
import { Effect } from "effect";

import { createDraftFn } from "~/item-authoring/fn/createDraftFn";
import { saveWithRepositoryFx } from "~/item-authoring/fx/saveWithRepositoryFx";
import type { CreateItemInputSchema } from "~/authoring-mcp/schema/CreateItemInputSchema";
import { notifyProjectChangedFx } from "~/authoring-mcp/fx/notifyProjectChangedFx";

/** Creates one item from the same draft and persistence path as the Editor UI. */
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
		resourceUid:
			project.resources.find(({ type }) => type === "artwork")?.uid ?? "missing-artwork",
		uid: createId(),
	});
	const { commit, item } = yield* saveWithRepositoryFx({
		config: project.config,
		expectedRevision: project.revision,
		item: {
			...draft,
			...input,
			lines:
				input.lines?.map((line) => ({
					...line,
					uid: createId(),
				})) ?? [],
		},
		projectId: project.projectId,
	});
	yield* notifyProjectChangedFx(notifyProjectChangedFn, project.projectId);
	return createItemMutationResultFn({
		revision: commit.revision,
		itemUids: [
			item.uid,
		],
		lineUids: item.lines.map(({ uid }) => uid),
		text: [
			"Created item.",
			`UID: ${item.uid}`,
			`Revision: ${commit.revision}`,
		].join("\n"),
	});
});
