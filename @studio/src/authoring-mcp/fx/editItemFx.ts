import type { ProjectPayloadSchema } from "~studio/project-authoring/schema/ProjectPayloadSchema";
import { createItemMutationResultFn } from "~studio/authoring-mcp/fn/createItemMutationResultFn";
import { Effect } from "effect";

import { patchItemsFx } from "~studio/item-authoring/fx/patchItemsFx";
import type { EditItemInputSchema } from "~studio/authoring-mcp/schema/EditItemInputSchema";
import { notifyProjectChangedFx } from "~studio/authoring-mcp/fx/notifyProjectChangedFx";

/** Applies one strict top-level replace patch to a snapshot-pinned canonical item. */
export const editItemFx = Effect.fn("editItemFx")(function* ({
	input,
	notifyProjectChangedFn,
	project,
}: {
	readonly input: EditItemInputSchema.Type;
	readonly notifyProjectChangedFn: (projectId: string) => void;
	readonly project: ProjectPayloadSchema.Type;
}) {
	yield* patchItemsFx({
		project,
		revision: project.revision,
		items: [
			input,
		],
	});
	yield* notifyProjectChangedFx(notifyProjectChangedFn, project.projectId);
	return createItemMutationResultFn({
		itemUids: [
			input.itemUid,
		],
		text: [
			"Edited item.",
			`UID: ${input.itemUid}`,
			`Replaced: ${Object.keys(input.patch).sort().join(", ")}`,
		].join("\n"),
	});
});
