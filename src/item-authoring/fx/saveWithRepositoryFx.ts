import { Effect } from "effect";

import type { ProjectRepositoryService } from "~/project-authoring/service/ProjectRepository";
import { ProjectOperationError } from "~/project-authoring/error/ProjectOperationError";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import type { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { prepareItemForSaveFn } from "~/item-authoring/fn/prepareItemForSaveFn";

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
	config,
	expectedRevision,
	item: candidate,
	projectId,
	repository,
}: {
	readonly config: GameConfigSchema.Type;
	readonly expectedRevision?: number;
	readonly item: Pick<ItemSchema.Type, "uid"> & Record<string, unknown>;
	readonly projectId: string;
	readonly repository: ProjectRepositoryService;
}) {
	const result = prepareItemForSaveFn({
		candidate,
		config,
	});
	if (!result.success) {
		const details = result.issues
			.slice(0, 3)
			.map((issue) => `${readIssuePathFn(issue.path) || "item"}: ${issue.message}`);
		const remaining = result.issues.length - details.length;
		const candidateLabel =
			candidate.uid === "" ? "Item candidate" : `Item candidate ${candidate.uid}`;
		return yield* Effect.fail(
			new ProjectOperationError({
				reason: "invalid-item",
				message: `${candidateLabel} ${result.kind === "schema" ? "does not satisfy the item schema and " : ""}was not saved: ${details.join("; ")}${remaining > 0 ? `; ${remaining} more validation issue(s)` : ""}`,
			}),
		);
	}
	const item = result.item;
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
