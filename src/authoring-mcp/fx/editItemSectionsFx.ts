import { Effect } from "effect";
import { match, P } from "ts-pattern";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import type { ItemPatchSchema } from "~/item-authoring/schema/ItemPatchSchema";
import { patchItemsFx } from "~/item-authoring/fx/patchItemsFx";
import { ProjectOperationError } from "~/project-authoring/error/ProjectOperationError";
import { ProjectRepositoryError } from "~/project-authoring/error/ProjectRepositoryError";
import type { ProjectPayloadSchema } from "~/project-authoring/schema/ProjectPayloadSchema";
import type { EditItemSectionsInputSchema } from "~/authoring-mcp/schema/EditItemSectionsInputSchema";
import type { ItemSectionMutationReceiptSchema } from "~/authoring-mcp/schema/ItemSectionMutationReceiptSchema";
import { createItemMutationResultFn } from "~/authoring-mcp/fn/createItemMutationResultFn";
import { notifyProjectChangedFx } from "~/authoring-mcp/fx/notifyProjectChangedFx";

type Edit<Value> =
	| {
			readonly operation: "create" | "replace";
			readonly value: Value;
	  }
	| {
			readonly operation: "delete";
			readonly uid: string;
	  }
	| {
			readonly operation: "order";
			readonly uids: readonly string[];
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

const readUidFn = (value: { readonly uid: string }) => value.uid;
const readLineUidFn = (value: { readonly lineUid: string }) => value.lineUid;

/** Only the selected array changes; identity and order checks never normalize peers. */
const editCollectionFn = <Value>(
	values: readonly Value[],
	edit: Edit<Value>,
	identityFn: (value: Value) => string,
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
			readonly operation: "configure" | "clear" | "bind-line";
		}
	>,
): Result<ItemSchema.Type> => {
	const updateFn = <Value>(
		values: readonly Value[],
		edit: Edit<Value>,
		identityFn: (value: Value) => string,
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
				section: "moves",
			},
			(op) =>
				updateFn(item.moves ?? [], op, readUidFn, (moves) => ({
					...item,
					moves,
				})),
		)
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
				section: "ruleSets",
			},
			(op) =>
				updateFn(item.ruleSets, op, readUidFn, (ruleSets) => ({
					...item,
					ruleSets,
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
				section: "influences",
			},
			(op) =>
				updateFn(item.influences, op, readUidFn, (influences) => ({
					...item,
					influences,
				})),
		)
		.with(
			{
				section: "reactions",
			},
			(op) =>
				updateFn(item.reactions ?? [], op, readUidFn, (reactions) => ({
					...item,
					reactions,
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
								"Production is absent; configure it before editing its bindings.",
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
				section: "interval.lines",
			},
			(op) => {
				const interval = item.interval;
				return interval === undefined
					? {
							success: false,
							message: "Interval is absent; configure it before editing its pool.",
						}
					: updateFn(interval.lines, op, readLineUidFn, (lines) => ({
							...item,
							interval: {
								...interval,
								lines,
							},
						}));
			},
		)
		.with(
			{
				section: "lifetime.lines",
			},
			(op) => {
				const lifetime = item.lifetime;
				return lifetime === undefined
					? {
							success: false,
							message: "Lifetime is absent; configure it before editing its pool.",
						}
					: updateFn(lifetime.lines, op, readLineUidFn, (lines) => ({
							...item,
							lifetime: {
								...lifetime,
								lines,
							},
						}));
			},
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
				operation: "configure",
				section: "production",
			},
			({ maxQueueSize }) => ({
				success: true as const,
				value: {
					...item,
					production: {
						...item.production,
						maxQueueSize,
						lines: item.production?.lines ?? [],
					},
				},
			}),
		)
		.with(
			{
				operation: "configure",
				section: "interval",
			},
			({ intervalMs }) => ({
				success: true as const,
				value: {
					...item,
					interval: {
						...item.interval,
						intervalMs,
						lines: item.interval?.lines ?? [],
					},
				},
			}),
		)
		.with(
			{
				operation: "configure",
				section: "lifetime",
			},
			({ durationMs }) => ({
				success: true as const,
				value: {
					...item,
					lifetime: {
						...item.lifetime,
						durationMs,
						lines: item.lifetime?.lines ?? [],
					},
				},
			}),
		)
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
		.with(
			{
				operation: "bind-line",
			},
			({ lineUid, enable, disable }) =>
				item.lines.some((line) => line.uid === lineUid)
					? {
							success: true as const,
							value: {
								...item,
								lines: item.lines.map((line) =>
									line.uid === lineUid
										? {
												...line,
												...(enable === undefined
													? {}
													: {
															enable,
														}),
												...(disable === undefined
													? {}
													: {
															disable,
														}),
											}
										: line,
								),
							},
						}
					: {
							success: false as const,
							message: `Line ${lineUid} does not exist on this Item.`,
						},
		)
		.otherwise((operation) => editDefinitionsFn(item, operation));

const readChangeFn = (
	operation: EditItemSectionsInputSchema.Operation,
): ItemSectionMutationReceiptSchema.Type["changes"][number] =>
	match(operation)
		.with(
			{
				operation: "bind-line",
			},
			({ operation, lineUid }) => ({
				operation,
				section: "lines" as const,
				uids: [
					lineUid,
				],
			}),
		)
		.with(
			{
				operation: P.union("configure", "clear"),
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
		.with(
			{
				section: P.union("interval.lines", "lifetime.lines"),
			},
			({ operation, section, value }) => ({
				operation,
				section,
				uids: [
					value.lineUid,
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
}: {
	readonly input: EditItemSectionsInputSchema.Type;
	readonly project: ProjectPayloadSchema.Type;
	readonly notifyProjectChangedFn: (projectId: string) => void;
}) {
	const { itemUid, revision, operations } = input;
	const current = project.config.itemById.get(itemUid);
	const failFx = (message: string) =>
		Effect.fail(
			new ProjectOperationError({
				reason: "invalid-item",
				message: `Item ${itemUid}: ${message}`,
			}),
		);
	if (current === undefined) return yield* failFx("Item does not exist.");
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
			.with("interval", "interval.lines", () => {
				patch.interval = item.interval ?? null;
			})
			.with("lifetime", "lifetime.lines", () => {
				patch.lifetime = item.lifetime ?? null;
			})
			.otherwise((section) => {
				Object.assign(patch, {
					[section]: item[section],
				});
			});
	}
	const commit = yield* patchItemsFx({
		project,
		revision,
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
		revision: commit.revision,
		itemUids: [
			itemUid,
		],
		text: `Edited Item ${itemUid}.\nRevision: ${commit.revision}\n${changes.map((change) => `${change.operation}: ${change.section}${change.uids.length === 0 ? "" : ` / ${change.uids.join(", ")}`}`).join("\n")}`,
	});
	return {
		...result,
		structuredContent: {
			...result.structuredContent,
			changes,
		},
	};
});
