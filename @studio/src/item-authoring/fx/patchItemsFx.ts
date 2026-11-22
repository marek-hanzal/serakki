import { formatDiagnosticPathFn } from "~studio/game-config-diagnostic/fn/formatDiagnosticPathFn";
import type { ProjectPayloadSchema } from "~studio/project-authoring/schema/ProjectPayloadSchema";
import { Effect } from "effect";
import { serializeGameConfigFn } from "~/game-config/fn/serializeGameConfigFn";
import { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { ProjectOperationError } from "~studio/project-authoring/error/ProjectOperationError";
import { ProjectRepositoryError } from "~studio/project-authoring/error/ProjectRepositoryError";
import { ProjectRepository } from "~studio/project-authoring/service/ProjectRepository";

import { applyItemChangeFn } from "~studio/item-authoring/fn/applyItemChangeFn";
import { prepareItemForSaveFn } from "~studio/item-authoring/fn/prepareItemForSaveFn";

/** Apply every Item's edits and patch, then admit the final candidate before one guarded commit. */
export const patchItemsFx = Effect.fn("patchItemsFx")(function* ({
	project,
	revision,
	items: changes,
}: {
	readonly project: ProjectPayloadSchema.Type;
	readonly revision: number;
	readonly items: ReadonlyArray<
		applyItemChangeFn.Change & {
			readonly itemUid: number;
		}
	>;
}) {
	const failFx = (message: string) =>
		Effect.fail(
			new ProjectOperationError({
				reason: "invalid-item",
				message,
			}),
		);
	if (changes.length < 1 || changes.length > 20)
		return yield* failFx("An item batch requires 1–20 Items.");
	if (revision !== project.revision)
		return yield* Effect.fail(
			new ProjectRepositoryError({
				operation: "replace-config",
				reason: "revision-conflict",
				message: `Revision ${revision} is stale; the open project is at revision ${project.revision}. Read the affected Items or entries again before editing.`,
			}),
		);
	const items = new Map(project.config.itemById);
	const targets = new Set<number>();
	for (const [index, { itemUid, ...change }] of changes.entries()) {
		const label = `items[${index}] (Item ${itemUid})`;
		if (targets.has(itemUid))
			return yield* failFx(`${label}: each item UID may appear only once.`);
		targets.add(itemUid);
		const current = items.get(itemUid);
		if (current === undefined)
			return yield* failFx(`${label}: Item ${itemUid} does not exist.`);
		const changed = applyItemChangeFn(current, change);
		if (!changed.success) return yield* failFx(`${label}, ${changed.message}`);
		const parsed = ItemSchema.safeParse(changed.candidate);
		if (!parsed.success) return yield* failFx(`${label}: ${parsed.error.message}`);
		items.set(itemUid, parsed.data);
	}
	const config = {
		...project.config,
		itemById: items,
	};
	for (const [index, { itemUid }] of changes.entries()) {
		const prepared = prepareItemForSaveFn({
			candidate: items.get(itemUid),
			config,
			referenceBaseline: project.config,
		});
		if (!prepared.success)
			return yield* failFx(
				`items[${index}] (Item ${itemUid}) was not saved: ${prepared.issues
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
