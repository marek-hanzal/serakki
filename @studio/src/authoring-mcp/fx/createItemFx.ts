import { readProjectOwnedUidsFn } from "~studio/game-config-source/fn/readProjectOwnedUidsFn";
import { formatDiagnosticPathFn } from "~studio/game-config-diagnostic/fn/formatDiagnosticPathFn";
import { readItemLineEntriesFn } from "~/production/fn/readItemLineEntriesFn";
import { serializeGameConfigFn } from "~/game-config/fn/serializeGameConfigFn";
import type { ProjectPayloadSchema } from "~studio/project-authoring/schema/ProjectPayloadSchema";
import { ProjectOperationError } from "~studio/project-authoring/error/ProjectOperationError";
import { ProjectRepositoryError } from "~studio/project-authoring/error/ProjectRepositoryError";
import { ProjectRepository } from "~studio/project-authoring/service/ProjectRepository";
import { createItemMutationReceiptFn } from "~studio/authoring-mcp/fn/createItemMutationReceiptFn";
import { allocateProjectUidFx } from "~studio/project-authoring/fx/allocateProjectUidFx";
import { Effect } from "effect";

import { createDraftFn } from "~studio/item-authoring/fn/createDraftFn";
import { prepareItemForSaveFn } from "~studio/item-authoring/fn/prepareItemForSaveFn";
import type { CreateItemInputSchema } from "~studio/authoring-mcp/schema/CreateItemInputSchema";
import { notifyProjectChangedFx } from "~studio/authoring-mcp/fx/notifyProjectChangedFx";

/** Creates one item from the Studio draft and commits the whole config through the guarded config replacement. */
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
	const candidate = {
		...draft,
		...fields,
	};
	const result = prepareItemForSaveFn({
		candidate,
		config: project.config,
	});
	if (!result.success) {
		const details = result.issues
			.slice(0, 3)
			.map((issue) => `${formatDiagnosticPathFn(issue.path)}: ${issue.message}`);
		const remaining = result.issues.length - details.length;
		return yield* Effect.fail(
			new ProjectOperationError({
				reason: "invalid-item",
				message: `Item candidate ${candidate.uid} ${result.kind === "schema" ? "does not satisfy the item schema and " : ""}was not saved: ${details.join("; ")}${remaining > 0 ? `; ${remaining} more validation issue(s)` : ""}`,
			}),
		);
	}
	const item = result.item;
	// Create intent must refuse a live collision rather than reinterpret it as an edit.
	if (project.config.itemById.has(item.uid))
		return yield* Effect.fail(
			new ProjectRepositoryError({
				operation: "replace-config",
				message: `Item ${item.uid} already exists.`,
			}),
		);
	const repository = yield* ProjectRepository;
	yield* repository.replaceConfigFx({
		projectId: project.projectId,
		expectedRevision: project.revision,
		config: serializeGameConfigFn({
			...project.config,
			itemById: new Map(project.config.itemById).set(item.uid, item),
		}),
	});
	yield* notifyProjectChangedFx(notifyProjectChangedFn, project.projectId);
	return createItemMutationReceiptFn({
		itemUids: [
			item.uid,
		],
		lineUids: readItemLineEntriesFn({
			item,
			itemUid: item.uid,
		}).map(({ line }) => line.uid),
	});
});
