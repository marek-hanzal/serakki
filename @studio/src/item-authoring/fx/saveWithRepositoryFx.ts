import { formatDiagnosticPathFn } from "~studio/game-config-diagnostic/fn/formatDiagnosticPathFn";
import { Effect } from "effect";

import { ProjectRepository } from "~studio/project-authoring/service/ProjectRepository";
import { ProjectOperationError } from "~studio/project-authoring/error/ProjectOperationError";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import type { GameConfig } from "~/game-config/type/GameConfig";
import { prepareItemForSaveFn } from "~studio/item-authoring/fn/prepareItemForSaveFn";

/** Validates and commits only the current Item in one repository write. */
export const saveWithRepositoryFx = Effect.fn("saveStudioItemWithRepositoryFx")(function* ({
	config,
	expectedRevision,
	createOnly,
	item: candidate,
	projectId,
}: {
	readonly config: GameConfig;
	readonly expectedRevision: number;
	readonly createOnly?: boolean;
	readonly item: Pick<ItemSchema.Type, "uid"> & Record<string, unknown>;
	readonly projectId: string;
}) {
	const result = prepareItemForSaveFn({
		candidate,
		config,
	});
	if (!result.success) {
		const details = result.issues
			.slice(0, 3)
			.map((issue) => `${formatDiagnosticPathFn(issue.path)}: ${issue.message}`);
		const remaining = result.issues.length - details.length;
		const candidateLabel =
			candidate.uid === 0 ? "Item candidate" : `Item candidate ${candidate.uid}`;
		return yield* Effect.fail(
			new ProjectOperationError({
				reason: "invalid-item",
				message: `${candidateLabel} ${result.kind === "schema" ? "does not satisfy the item schema and " : ""}was not saved: ${details.join("; ")}${remaining > 0 ? `; ${remaining} more validation issue(s)` : ""}`,
			}),
		);
	}
	const item = result.item;
	const repository = yield* ProjectRepository;
	const commit = yield* repository.upsertItemFx({
		expectedRevision,
		createOnly,
		projectId,
		item,
	});
	return {
		commit,
		item,
	} as const;
});
