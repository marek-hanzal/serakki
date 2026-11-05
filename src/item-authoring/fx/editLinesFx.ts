import type { ProjectPayloadSchema } from "~/project-authoring/schema/ProjectPayloadSchema";
import type { ProjectCommitPayloadSchema } from "~/project-authoring/schema/ProjectCommitPayloadSchema";
import { serializeGameConfigFn } from "~/game-config/fn/serializeGameConfigFn";
import { match } from "ts-pattern";
import { RuntimeIdentityFx } from "~/runtime-identity/context/RuntimeIdentityFx";
import { Effect } from "effect";

import type { LineSchema } from "~/production-line/schema/LineSchema";
import { ProjectOperationError } from "~/project-authoring/error/ProjectOperationError";
import { ProjectRepositoryError } from "~/project-authoring/error/ProjectRepositoryError";

import { ProjectRepository } from "~/project-authoring/service/ProjectRepository";
import { prepareItemForSaveFn } from "~/item-authoring/fn/prepareItemForSaveFn";

const readIssuePathFn = (path: readonly PropertyKey[]): string =>
	path.reduce<string>(
		(text, segment) =>
			typeof segment === "number"
				? `${text}[${segment}]`
				: `${text}${text === "" ? "" : "."}${String(segment)}`,
		"",
	);

/** Builds the whole line batch before one existing best-effort repository commit. */
export const editLinesFx = Effect.fn("editItemLinesFx")(function* ({
	project,
	revision,
	operations,
}: {
	readonly project: ProjectPayloadSchema.Type;
	readonly revision: number;
	readonly operations: ReadonlyArray<editLinesFx.Operation>;
}): Effect.fn.Return<
	editLinesFx.Output,
	ProjectOperationError | ProjectRepositoryError,
	ProjectRepository
> {
	if (operations.length < 1 || operations.length > 20)
		return yield* Effect.fail(
			new ProjectOperationError({
				reason: "invalid-item",
				message: "A line batch requires 1–20 operations.",
			}),
		);
	const items = new Map(project.config.itemById);
	const targets = new Set<string>();
	const touched = new Map<string, number[]>();
	const applied: editLinesFx.AppliedOperation[] = [];
	for (const [index, operation] of operations.entries()) {
		const { itemUid } = operation;
		const lineUid =
			operation.operation === "create" ? yield* yield* RuntimeIdentityFx : operation.lineUid;
		const failFx = (message: string) =>
			Effect.fail(
				new ProjectOperationError({
					reason: "invalid-item",
					message: `Operation ${index + 1} (${operation.operation}, item ${itemUid}, line ${lineUid}): ${message}`,
				}),
			);
		const item = items.get(itemUid);
		if (item === undefined) return yield* failFx(`Item ${itemUid} does not exist.`);
		if (revision !== project.revision)
			return yield* Effect.fail(
				new ProjectRepositoryError({
					operation: "replace-config",
					reason: "revision-conflict",
					message: `Revision ${revision} is stale; the open project is at revision ${project.revision}. Read the project again before editing lines.`,
				}),
			);
		const target = JSON.stringify([
			itemUid,
			lineUid,
		]);
		if (targets.has(target))
			return yield* failFx("Each item/line pair may be edited only once per batch.");
		targets.add(target);
		const selectedIndex = item.lines.findIndex((line) => line.uid === lineUid);
		if (operation.operation !== "create" && selectedIndex === -1)
			return yield* failFx(`Line ${lineUid} does not exist on item ${itemUid}.`);
		const canonical: editLinesFx.AppliedOperation =
			operation.operation === "delete"
				? operation
				: {
						...operation,
						line: {
							...operation.line,
							uid: lineUid,
						},
					};
		applied.push(canonical);
		const lines = match(canonical)
			.with(
				{
					operation: "create",
				},
				({ line }) => [
					...item.lines,
					line,
				],
			)
			.with(
				{
					operation: "delete",
				},
				() => item.lines.filter((_line, lineIndex) => lineIndex !== selectedIndex),
			)
			.with(
				{
					operation: "replace",
				},
				(canonical) =>
					item.lines.map((line, lineIndex) =>
						lineIndex === selectedIndex ? canonical.line : line,
					),
			)
			.exhaustive();
		items.set(itemUid, {
			...item,
			lines,
		});
		const indices = touched.get(itemUid) ?? [];
		indices.push(index + 1);
		touched.set(itemUid, indices);
	}
	// Validate completed items, not intermediate states between edits on the same owner.
	for (const [itemUid, indices] of touched) {
		const result = prepareItemForSaveFn({
			candidate: items.get(itemUid),
			config: {
				...project.config,
				itemById: items,
			},
		});
		if (!result.success) {
			const originalLineUids = new Set(
				project.config.itemById.get(itemUid)?.lines.map((line) => line.uid) ?? [],
			);
			const details = result.issues.slice(0, 3).map((issue) => {
				const lineIndex =
					issue.path[0] === "lines" && typeof issue.path[1] === "number"
						? issue.path[1]
						: undefined;
				const lineUid =
					lineIndex === undefined ? undefined : items.get(itemUid)?.lines[lineIndex]?.uid;
				const existingLineUid =
					lineUid !== undefined && originalLineUids.has(lineUid) ? lineUid : undefined;
				const operationIndex = applied.findIndex(
					(operation) =>
						operation.itemUid === itemUid &&
						operation.operation !== "delete" &&
						operation.line.uid === lineUid,
				);
				return `${operationIndex < 0 ? "" : `operation ${operationIndex + 1}; `}${existingLineUid === undefined ? "" : `line ${existingLineUid}; `}${readIssuePathFn(issue.path) || "item"}: ${issue.message}`;
			});
			const remaining = result.issues.length - details.length;
			return yield* Effect.fail(
				new ProjectOperationError({
					reason: "invalid-item",
					message: `Operations ${indices.join(", ")} (item ${itemUid}): ${details.join("; ")}${remaining > 0 ? `; ${remaining} more validation issue(s)` : ""}`,
				}),
			);
		}
		items.set(itemUid, result.item);
	}

	const committedOperations: editLinesFx.AppliedOperation[] = [];
	for (const operation of applied) {
		if (operation.operation === "delete") {
			committedOperations.push(operation);
			continue;
		}
		const line = items
			.get(operation.itemUid)
			?.lines.find((line) => line.uid === operation.line.uid);
		if (line === undefined)
			return yield* Effect.fail(
				new ProjectOperationError({
					reason: "invalid-item",
					message: `Canonical line ${operation.line.uid} is missing after preparation.`,
				}),
			);
		committedOperations.push({
			...operation,
			line,
		});
	}
	const repository = yield* ProjectRepository;
	const commit = yield* repository.replaceConfigFx({
		projectId: project.projectId,
		expectedRevision: revision,
		config: serializeGameConfigFn({
			...project.config,
			itemById: items,
		}),
	});
	return {
		commit,
		operations: committedOperations,
	};
});

export namespace editLinesFx {
	export interface Output {
		readonly commit: ProjectCommitPayloadSchema.Type;
		readonly operations: readonly AppliedOperation[];
	}
	export type AppliedOperation =
		| {
				readonly operation: "create";
				readonly itemUid: string;
				readonly line: LineSchema.Type;
		  }
		| {
				readonly operation: "replace";
				readonly itemUid: string;
				readonly lineUid: string;
				readonly line: LineSchema.Type;
		  }
		| {
				readonly operation: "delete";
				readonly itemUid: string;
				readonly lineUid: string;
		  };

	export type Operation =
		| {
				readonly operation: "create";
				readonly itemUid: string;
				readonly line: Omit<LineSchema.Type, "uid">;
		  }
		| {
				readonly operation: "replace";
				readonly itemUid: string;
				readonly lineUid: string;
				readonly line: Omit<LineSchema.Type, "uid">;
		  }
		| {
				readonly operation: "delete";
				readonly itemUid: string;
				readonly lineUid: string;
		  };
}
