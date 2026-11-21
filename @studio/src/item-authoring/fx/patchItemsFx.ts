import { formatDiagnosticPathFn } from "~studio/game-config-diagnostic/fn/formatDiagnosticPathFn";
import type { ProjectPayloadSchema } from "~studio/project-authoring/schema/ProjectPayloadSchema";
import { Effect } from "effect";
import { serializeGameConfigFn } from "~studio/game-config/fn/serializeGameConfigFn";
import { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { ProjectOperationError } from "~studio/project-authoring/error/ProjectOperationError";
import { ProjectRepositoryError } from "~studio/project-authoring/error/ProjectRepositoryError";
import { ProjectRepository } from "~studio/project-authoring/service/ProjectRepository";

import type { ItemPatchSchema } from "~studio/item-authoring/schema/ItemPatchSchema";
import { prepareItemForSaveFn } from "~studio/item-authoring/fn/prepareItemForSaveFn";

/** Admit all completed replacements against the final candidate before one guarded commit. */
export const patchItemsFx = Effect.fn("patchItemsFx")(function* ({
	project,
	revision,
	items: patches,
}: {
	readonly project: ProjectPayloadSchema.Type;
	readonly revision: number;
	readonly items: ReadonlyArray<{
		readonly itemUid: number;
		readonly patch: ItemPatchSchema.Type;
	}>;
}) {
	const failFx = (message: string) =>
		Effect.fail(
			new ProjectOperationError({
				reason: "invalid-item",
				message,
			}),
		);
	if (patches.length < 1 || patches.length > 20)
		return yield* failFx("An item batch requires 1–20 patches.");
	if (revision !== project.revision)
		return yield* Effect.fail(
			new ProjectRepositoryError({
				operation: "replace-config",
				reason: "revision-conflict",
				message: `Revision ${revision} is stale; the open project is at revision ${project.revision}. Read the affected Items or focused sections again before editing.`,
			}),
		);
	const items = new Map(project.config.itemById);
	const targets = new Set<number>();
	for (const [index, { itemUid, patch }] of patches.entries()) {
		const label = `Patch ${index + 1} (item ${itemUid})`;
		if (targets.has(itemUid))
			return yield* failFx(`${label}: each item UID may appear only once.`);
		targets.add(itemUid);
		const current = items.get(itemUid);
		if (current === undefined)
			return yield* failFx(`${label}: Item ${itemUid} does not exist.`);
		const candidate: Record<string, unknown> = {
			...current,
		};
		for (const [field, value] of Object.entries(patch)) {
			if (value === null) delete candidate[field];
			else candidate[field] = value;
		}
		const parsed = ItemSchema.safeParse(candidate);
		if (!parsed.success) return yield* failFx(`${label}: ${parsed.error.message}`);
		items.set(itemUid, parsed.data);
	}
	const config = {
		...project.config,
		itemById: items,
	};
	for (const [index, { itemUid }] of patches.entries()) {
		const prepared = prepareItemForSaveFn({
			candidate: items.get(itemUid),
			config,
			referenceBaseline: project.config,
		});
		if (!prepared.success)
			return yield* failFx(
				`Patch ${index + 1} (item ${itemUid}) was not saved: ${prepared.issues
					.slice(0, 3)
					.map(
						({ path, message }) =>
							`${formatDiagnosticPathFn([
								"items",
								itemUid,
								...path,
							])}: ${message}`,
					)
					.join("; ")}`,
			);
		items.set(itemUid, prepared.item);
	}
	const repository = yield* ProjectRepository;
	return yield* repository.replaceConfigFx({
		projectId: project.projectId,
		expectedRevision: revision,
		config: serializeGameConfigFn(config),
	});
});
