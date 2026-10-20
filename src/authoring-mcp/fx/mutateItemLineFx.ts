import type { ProjectPayloadSchema } from "~/project-authoring/schema/ProjectPayloadSchema";
import { createItemMutationResultFn } from "~/authoring-mcp/fn/createItemMutationResultFn";
import { match } from "ts-pattern";
import { Effect } from "effect";

import { editLinesFx } from "~/item-authoring/fx/editLinesFx";
import type { CreateItemLineInputSchema } from "~/authoring-mcp/schema/CreateItemLineInputSchema";
import type { DeleteItemLineInputSchema } from "~/authoring-mcp/schema/DeleteItemLineInputSchema";
import type { ReplaceItemLineInputSchema } from "~/authoring-mcp/schema/ReplaceItemLineInputSchema";
import { notifyProjectChangedFx } from "~/authoring-mcp/fx/notifyProjectChangedFx";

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
	const previousDefaults =
		input.operation === "create" && input.line.default
			? (project.config.itemById.get(input.itemUid)?.lines ?? []).filter(
					(line) => line.default,
				)
			: [];
	const operations: editLinesFx.Operation[] = previousDefaults.map((line) => {
		const { uid, ...authoringLine } = line;
		return {
			operation: "replace",
			itemUid: input.itemUid,
			lineUid: uid,
			line: {
				...authoringLine,
				default: false,
			},
		};
	});
	operations.push(input);
	const { commit, operations: applied } = yield* editLinesFx({
		project,
		revision: input.revision,
		operations,
	});

	const operation = applied.at(-1)!;
	const lineUid = operation.operation === "create" ? operation.line.uid : operation.lineUid;
	yield* notifyProjectChangedFx(notifyProjectChangedFn, project.projectId);
	return createItemMutationResultFn({
		revision: commit.revision,
		itemUids: [
			input.itemUid,
		],
		lineUids: [
			lineUid,
			...applied.map((operation) =>
				operation.operation === "create" ? operation.line.uid : operation.lineUid,
			),
		],
		text: [
			`${match(input.operation)
				.with("create", () => "Created")
				.with("delete", () => "Deleted")
				.with("replace", () => "Replaced")
				.exhaustive()} item line.`,
			`Item UID: ${input.itemUid}`,
			`Line UID: ${lineUid}`,
			...(previousDefaults.length > 0
				? [
						`Disabled previous Default Line UID${previousDefaults.length === 1 ? "" : "s"}: ${previousDefaults.map((line) => line.uid).join(", ")}`,
					]
				: []),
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
