import type { ProjectPayloadSchema } from "~/project-authoring/schema/ProjectPayloadSchema";
import { createItemMutationResultFn } from "~/authoring-mcp/fn/createItemMutationResultFn";
import { Effect } from "effect";

import { patchItemsFx } from "~/item-authoring/fx/patchItemsFx";
import type { EditItemInputSchema } from "~/authoring-mcp/schema/EditItemInputSchema";
import { notifyProjectChangedFx } from "~/authoring-mcp/fx/notifyProjectChangedFx";

/** Applies one strict top-level replace patch to a revision-pinned canonical item. */
export const editItemFx = Effect.fn("editItemFx")(function* ({
	input,
	notifyProjectChangedFn,
	project,
}: {
	readonly input: EditItemInputSchema.Type;
	readonly notifyProjectChangedFn: (projectId: string) => void;
	readonly project: ProjectPayloadSchema.Type;
}) {
	const commit = yield* patchItemsFx({
		project,
		revision: input.revision ?? project.revision,
		items: [
			input,
		],
	});
	yield* notifyProjectChangedFx(notifyProjectChangedFn, project.projectId);
	return createItemMutationResultFn({
		revision: commit.revision,
		itemUids: [
			input.itemUid,
		],
		text: [
			"Edited item.",
			`UID: ${input.itemUid}`,
			`Revision: ${commit.revision}`,
			`Replaced: ${Object.keys(input.patch).sort().join(", ")}`,
		].join("\n"),
	});
});
