// long-file: 424 lines; one Item section batch edit: shared edit model, per-section collection edits and change receipts.
import { Effect } from "effect";
import { isMatching, match } from "ts-pattern";
import type { createMcpEvidenceFx } from "~studio/authoring-mcp/fx/createMcpEvidenceFx";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import type { ItemPatchSchema } from "~studio/item-authoring/schema/ItemPatchSchema";
import { patchItemsFx } from "~studio/item-authoring/fx/patchItemsFx";
import { ProjectOperationError } from "~studio/project-authoring/error/ProjectOperationError";
import { ProjectRepositoryError } from "~studio/project-authoring/error/ProjectRepositoryError";
import type { ProjectPayloadSchema } from "~studio/project-authoring/schema/ProjectPayloadSchema";
import type { EditItemSectionsInputSchema } from "~studio/authoring-mcp/schema/EditItemSectionsInputSchema";
import type { ItemSectionMutationReceiptSchema } from "~studio/authoring-mcp/schema/ItemSectionMutationReceiptSchema";
import { createItemMutationResultFn } from "~studio/authoring-mcp/fn/createItemMutationResultFn";
import { notifyProjectChangedFx } from "~studio/authoring-mcp/fx/notifyProjectChangedFx";

type Edit<Value> =
	| {
			readonly operation: "create" | "replace";
			readonly value: Value;
	  }
	| {
			readonly operation: "delete";
			readonly uid: number;
	  }
	| {
			readonly operation: "order";
			readonly uids: readonly number[];
	  };
type Result<Value> =
	| {
			readonly success: true;
			readonly value: Value;
	  }
	| {
			readonly success: false;
			readonly message: string;
	  };

const readUidFn = (value: { readonly uid: number }) => value.uid;

/** Only the selected array changes; identity and order checks never normalize peers. */
const editCollectionFn = <Value>(
	values: readonly Value[],
	edit: Edit<Value>,
	identityFn: (value: Value) => number,
): Result<Value[]> => {
	if (edit.operation === "order") {
		const byUid = new Map(
			values.map((value) => [
				identityFn(value),
				value,
			]),
		);
		if (
			edit.uids.length !== values.length ||
			new Set(edit.uids).size !== values.length ||
			edit.uids.some((uid) => !byUid.has(uid))
		)
			return {
				success: false,
				message: "uids must contain every current identity exactly once.",
			};
		return {
			success: true,
			value: edit.uids.flatMap((uid) => {
				const value = byUid.get(uid);
				return value === undefined
					? []
					: [
							value,
						];
			}),
		};
	}
	const uid = edit.operation === "delete" ? edit.uid : identityFn(edit.value);
	const exists = values.some((value) => identityFn(value) === uid);
	if (edit.operation === "create" ? exists : !exists)
		return {
			success: false,
			message: `Definition ${uid} ${exists ? "already exists" : "does not exist"} in this Item section.`,
		};
	return {
		success: true,
		value: match(edit)
			.with(
				{
					operation: "create",
				},
				({ value }) => [
					...values,
					value,
				],
			)
			.with(
				{
					operation: "replace",
				},
				({ value }) =>
					values.map((current) => (identityFn(current) === uid ? value : current)),
			)
			.with(
				{
					operation: "delete",
				},
				() => values.filter((current) => identityFn(current) !== uid),
			)
			.exhaustive(),
	};
};

const editDefinitionsFn = (
	item: ItemSchema.Type,
	operation: Exclude<
		EditItemSectionsInputSchema.Operation,
		{
			readonly operation: "clear";
		}
	>,
): Result<ItemSchema.Type> => {
	const updateFn = <Value>(
		values: readonly Value[],
		edit: Edit<Value>,
		identityFn: (value: Value) => number,
		replaceFn: (values: Value[]) => ItemSchema.Type,
	): Result<ItemSchema.Type> => {
		const result = editCollectionFn(values, edit, identityFn);
		return result.success
			? {
					success: true,
					value: replaceFn(result.value),
				}
			: result;
	};
	return match(operation)
		.returnType<Result<ItemSchema.Type>>()
		.with(
			{
				section: "counters",
			},
			(op) =>
				updateFn(item.counters ?? [], op, readUidFn, (counters) => ({
					...item,
					counters,
				})),
		)
		.with(
			{
				section: "conditions",
			},
			(op) =>
				updateFn(item.conditions, op, readUidFn, (conditions) => ({
					...item,
					conditions,
				})),
		)
		.with(
			{
				section: "production.lines",
			},
			(op) => {
				const production = item.production;
				return production === undefined
					? {
							success: false,
							message:
								"Production is absent; add it with edit_items before editing its Lines.",
						}
					: updateFn(production.lines, op, readUidFn, (lines) => ({
							...item,
							production: {
								...production,
								lines,
							},
						}));
			},
		)
		.with(
			{
				section: "interval",
			},
			(op) =>
				updateFn(item.interval ?? [], op, readUidFn, (interval) => ({
					...item,
					interval: interval.length ? interval : undefined,
				})),
		)
		.exhaustive();
};

const applyOperationFn = (
	item: ItemSchema.Type,
	operation: EditItemSectionsInputSchema.Operation,
): Result<ItemSchema.Type> =>
	match(operation)
		.with(
			{
				operation: "clear",
			},
			({ section }) =>
				item[section] === undefined
					? {
							success: false as const,
							message: `${section} is absent.`,
						}
					: {
							success: true as const,
							value: {
								...item,
								[section]: undefined,
							},
						},
		)
		.otherwise((operation) => editDefinitionsFn(item, operation));

const readChangeFn = (
	operation: EditItemSectionsInputSchema.Operation,
): ItemSectionMutationReceiptSchema.Type["changes"][number] =>
	match(operation)
		.with(
			{
				operation: "clear",
			},
			({ operation, section }) => ({
				operation,
				section,
				uids: [],
			}),
		)
		.with(
			{
				operation: "order",
			},
			({ operation, section, uids }) => ({
				operation,
				section,
				uids,
			}),
		)
		.with(
			{
				operation: "delete",
			},
			({ operation, section, uid }) => ({
				operation,
				section,
				uids: [
					uid,
				],
			}),
		)
		.otherwise(({ operation, section, value }) => ({
			operation,
			section,
			uids: [
				value.uid,
			],
		}));

/** Assemble local changes, then reuse whole-candidate admission and its repository lock once. */
export const editItemSectionsFx = Effect.fn("editItemSectionsFx")(function* ({
	input,
	project,
	notifyProjectChangedFn,
	publishEvidenceFx,
	epoch,
}: {
	readonly input: EditItemSectionsInputSchema.Type;
	readonly project: ProjectPayloadSchema.Type;
	readonly notifyProjectChangedFn: (projectId: string) => void;
	readonly publishEvidenceFx: createMcpEvidenceFx.Output["publishFx"];
	readonly epoch: number;
}) {
	const { itemUid, operations, publishEvidence } = input;
	const current = project.config.itemById.get(itemUid);
	const failFx = (message: string) =>
		Effect.fail(
			new ProjectOperationError({
				reason: "invalid-item",
				message: `Item ${itemUid}: ${message}`,
			}),
		);
	if (current === undefined) return yield* failFx("Item does not exist.");
	const [operation] = operations;
	const recipeUid =
		publishEvidence === true &&
		operations.length === 1 &&
		isMatching(
			{
				operation: "replace",
				section: "production.lines",
			},
			operation,
		)
			? operation.value.uid
			: undefined;
	if (publishEvidence === true && recipeUid === undefined)
		return yield* failFx("publishEvidence requires exactly one production.lines replacement.");
	let item = current;
	const patch: ItemPatchSchema.Type = {};
	const changes = operations.map(readChangeFn);
	for (const [index, operation] of operations.entries()) {
		const result = applyOperationFn(item, operation);
		const change = changes[index];
		if (!result.success)
			return yield* failFx(
				`Operation ${index + 1} (${change.section} ${change.uids.join(", ")}): ${result.message}`,
			);
		item = result.value;
		match(change.section)
			.with("production", "production.lines", () => {
				patch.production = item.production ?? null;
			})
			.with("interval", () => {
				patch.interval = item.interval ?? null;
			})
			.otherwise((section) => {
				Object.assign(patch, {
					[section]: item[section],
				});
			});
	}
	const commit = yield* patchItemsFx({
		project,
		revision: project.revision,
		items: [
			{
				itemUid,
				patch,
			},
		],
	}).pipe(
		Effect.mapError((error) => {
			const message = `Item ${itemUid}; targets ${changes.map((change) => `${change.section}${change.uids.length === 0 ? "" : ` [${change.uids.join(", ")}]`}`).join("; ")}: ${error.message}`;
			return match(error)
				.with(
					{
						_tag: "StudioProjectError",
					},
					(error) =>
						new ProjectOperationError({
							reason: error.reason,
							cause: error.cause,
							message,
						}),
				)
				.with(
					{
						_tag: "StudioProjectRepositoryError",
					},
					(error) =>
						new ProjectRepositoryError({
							operation: error.operation,
							reason: error.reason,
							diagnostics: error.diagnostics,
							cause: error.cause,
							message,
						}),
				)
				.exhaustive();
		}),
	);
	yield* notifyProjectChangedFx(notifyProjectChangedFn, project.projectId);
	const result = createItemMutationResultFn({
		itemUids: [
			itemUid,
		],
		text: `Edited Item ${itemUid}.\n${changes.map((change) => `${change.operation}: ${change.section}${change.uids.length === 0 ? "" : ` / ${change.uids.join(", ")}`}`).join("\n")}`,
	});
	const structuredContent = {
		...result.structuredContent,
		changes,
	};
	if (recipeUid === undefined)
		return {
			...result,
			structuredContent,
		};

	const before = current.production?.lines.find(({ uid }) => uid === recipeUid);
	const after = commit.config.itemById
		.get(itemUid)
		?.production?.lines.find(({ uid }) => uid === recipeUid);
	const evidence =
		before === undefined || after === undefined
			? {
					unavailable: "The exact recipe could not be resolved in the accepted edit.",
				}
			: yield* publishEvidenceFx({
					epoch,
					projectId: commit.projectId,
					segment: `r-${commit.revision}`,
					name: `Recipe edit ${recipeUid} (revision ${commit.revision})`,
					text: JSON.stringify({
						projectId: commit.projectId,
						itemUid,
						recipeUid,
						previousRevision: commit.previousRevision,
						revision: commit.revision,
						before,
						after,
						readCurrent: {
							name: "item_section_read",
							arguments: {
								itemUid,
								section: "production.lines",
								uid: recipeUid,
							},
						},
					}),
				});
	return {
		...result,
		structuredContent: {
			...structuredContent,
			...("uri" in evidence
				? {
						evidenceUri: evidence.uri,
					}
				: {
						evidenceUnavailable: evidence.unavailable,
					}),
		},
	};
});
