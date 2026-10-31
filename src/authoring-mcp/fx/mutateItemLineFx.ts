import type { ProjectPayloadSchema } from "~/project-authoring/schema/ProjectPayloadSchema";
import { createItemMutationResultFn } from "~/authoring-mcp/fn/createItemMutationResultFn";
import { match } from "ts-pattern";
import { Effect } from "effect";

import { editLinesFx } from "~/item-authoring/fx/editLinesFx";
import type { CreateItemLineInputSchema } from "~/authoring-mcp/schema/CreateItemLineInputSchema";
import type { DeleteItemLineInputSchema } from "~/authoring-mcp/schema/DeleteItemLineInputSchema";
import type { ReplaceItemLineInputSchema } from "~/authoring-mcp/schema/ReplaceItemLineInputSchema";
import { notifyProjectChangedFx } from "~/authoring-mcp/fx/notifyProjectChangedFx";

const readAppliedLineUidFn = (operation: editLinesFx.AppliedOperation) =>
	match(operation)
		.with(
			{
				operation: "create",
			},
			({ line }) => line.uid,
		)
		.otherwise(({ lineUid }) => lineUid);

/** One revision-guarded line edit; the repository rechecks admission before committing. */
export const mutateItemLineFx = Effect.fn("mutateItemLineFx")(function* ({
	input,
	notifyProjectChangedFn,
	project,
}: {
	readonly input: mutateItemLineFx.Command;
	readonly notifyProjectChangedFn: (projectId: string) => void;
	readonly project: ProjectPayloadSchema.Type;
}) {
	const { commit, operations: applied } = yield* editLinesFx({
		project,
		revision: input.revision,
		operations: [
			input,
		],
	});

	const operation = applied.at(-1)!;
	const lineUid = readAppliedLineUidFn(operation);
	yield* notifyProjectChangedFx(notifyProjectChangedFn, project.projectId);
	return createItemMutationResultFn({
		revision: commit.revision,
		itemUids: [
			input.itemUid,
		],
		lineUids: [
			lineUid,
			...applied.map(readAppliedLineUidFn),
		],
		text: [
			`${match(input.operation)
				.with("create", () => "Created")
				.with("delete", () => "Deleted")
				.with("replace", () => "Replaced")
				.exhaustive()} item line.`,
			`Item UID: ${input.itemUid}`,
			`Line UID: ${lineUid}`,
			`Revision: ${commit.revision}`,
		].join("\n"),
	});
});

export namespace mutateItemLineFx {
	export type Command =
		| (CreateItemLineInputSchema.Type & {
				readonly operation: "create";
		  })
		| (ReplaceItemLineInputSchema.Type & {
				readonly operation: "replace";
		  })
		| (DeleteItemLineInputSchema.Type & {
				readonly operation: "delete";
		  });
}
