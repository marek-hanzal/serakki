import { Effect } from "effect";

import type { ProjectRepositoryService } from "~/project-authoring/service/ProjectRepository";
import { ProjectOperationError } from "~/project-authoring/error/ProjectOperationError";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { ItemSchema as CanonicalItemSchema } from "~/item-definition/schema/ItemSchema";
import { readItemDefaultLineConflictsFn } from "~/game-config-validation/fn/readItemDefaultLineConflictsFn";

const readIssuePathFn = (path: readonly PropertyKey[]): string =>
	path.reduce<string>(
		(text, segment) =>
			typeof segment === "number"
				? `${text}[${segment}]`
				: `${text}${text === "" ? "" : "."}${String(segment)}`,
		"",
	);

/** Validates and persists one item through the canonical editor repository. */
export const saveWithRepositoryFx = Effect.fn("saveEditorItemWithRepositoryFx")(function* ({
	expectedRevision,
	item: candidate,
	projectId,
	repository,
}: {
	readonly expectedRevision?: number;
	readonly item: Pick<ItemSchema.Type, "uid"> & Record<string, unknown>;
	readonly projectId: string;
	readonly repository: ProjectRepositoryService;
}) {
	const result = CanonicalItemSchema.safeParse(candidate);
	if (!result.success) {
		const details = result.error.issues
			.slice(0, 3)
			.map((issue) => `${readIssuePathFn(issue.path) || "item"}: ${issue.message}`);
		const remaining = result.error.issues.length - details.length;
		const candidateLabel =
			candidate.uid === "" ? "Item candidate" : `Item candidate ${candidate.uid}`;
		return yield* Effect.fail(
			new ProjectOperationError({
				reason: "invalid-item",
				message: `${candidateLabel} does not satisfy the item schema and was not saved: ${details.join("; ")}${remaining > 0 ? `; ${remaining} more validation issue(s)` : ""}`,
				cause: result.error,
			}),
		);
	}
	const item = result.data;
	const conflict = readItemDefaultLineConflictsFn(item.uid, item)[0];
	if (conflict !== undefined)
		return yield* Effect.fail(
			new ProjectOperationError({
				reason: "invalid-item",
				message: `Item candidate ${item.uid} was not saved: ${readIssuePathFn(conflict.path.slice(2))}: ${conflict.message}`,
			}),
		);
	const commit = yield* repository.upsertItemFx({
		expectedRevision,
		projectId,
		item,
	});
	return {
		commit,
		item,
	} as const;
});
