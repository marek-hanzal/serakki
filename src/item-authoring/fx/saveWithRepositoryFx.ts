import { Effect } from "effect";

import { ProjectRepository } from "~/project-authoring/service/ProjectRepository";
import { ProjectOperationError } from "~/project-authoring/error/ProjectOperationError";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import type { GameConfig } from "~/game-config/type/GameConfig";
import { prepareItemForSaveFn } from "~/item-authoring/fn/prepareItemForSaveFn";
import type { GroupMembershipChanges } from "~/item-authoring/type/GroupMembershipChanges";
import { applyGroupMembershipChangesFn } from "~/item-authoring/fn/applyGroupMembershipChangesFn";
import { serializeGameConfigFn } from "~/game-config/fn/serializeGameConfigFn";

const readIssuePathFn = (path: readonly PropertyKey[]): string =>
	path.reduce<string>(
		(text, segment) =>
			typeof segment === "number"
				? `${text}[${segment}]`
				: `${text}${text === "" ? "" : "."}${String(segment)}`,
		"",
	);

/** Validates one Item and commits its sibling membership edits in the same repository write. */
export const saveWithRepositoryFx = Effect.fn("saveStudioItemWithRepositoryFx")(function* ({
	config,
	expectedRevision,
	item: candidate,
	groupMembershipChanges,
	projectId,
}: {
	readonly config: GameConfig;
	readonly expectedRevision?: number;
	readonly item: Pick<ItemSchema.Type, "uid"> & Record<string, unknown>;
	readonly groupMembershipChanges?: GroupMembershipChanges;
	readonly projectId: string;
}) {
	const membershipCandidate = applyGroupMembershipChangesFn({
		config,
		changes: groupMembershipChanges,
	});
	if (!membershipCandidate.success)
		return yield* Effect.fail(
			new ProjectOperationError({
				reason: "invalid-item",
				message: membershipCandidate.message,
			}),
		);
	const result = prepareItemForSaveFn({
		candidate,
		config: membershipCandidate.config,
		referenceBaseline: config,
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
	const repository = yield* ProjectRepository;
	const hasMembershipChanges = Object.keys(groupMembershipChanges ?? {}).length > 0;
	if (hasMembershipChanges && expectedRevision === undefined)
		return yield* Effect.fail(
			new ProjectOperationError({
				reason: "invalid-item",
				message: "Group membership changes require the current project revision.",
			}),
		);
	const commit =
		hasMembershipChanges && expectedRevision !== undefined
			? yield* repository.replaceConfigFx({
					expectedRevision,
					projectId,
					config: serializeGameConfigFn({
						...membershipCandidate.config,
						itemById: new Map(membershipCandidate.config.itemById).set(item.uid, item),
					}),
				})
			: yield* repository.upsertItemFx({
					expectedRevision,
					projectId,
					item,
				});
	return {
		commit,
		item,
	} as const;
});
