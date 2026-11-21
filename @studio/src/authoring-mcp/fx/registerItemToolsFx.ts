// long-file: 569 lines; one Item tool family: discovery, single and batch reads with their text projections, creation, patches and impact-guarded deletion.
import type { CallToolResult } from "@modelcontextprotocol/server";
import { Effect, Order } from "effect";
import { z } from "zod";
import { escapeJsonLineSeparatorsFn } from "~/single-line-text/fn/escapeJsonLineSeparatorsFn";
import { readSingleLineValueFn } from "~/single-line-text/fn/readSingleLineValueFn";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { OpaqueIdSchema } from "~/game-value/schema/OpaqueIdSchema";
import { readInteractionOutcomeEntriesFn } from "~studio/item-apply-receive/fn/readInteractionOutcomeEntriesFn";
import { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { readOutcomeRollsFn } from "~studio/outcome/fn/readOutcomeRollsFn";
import { readOutcomeSetsFn } from "~studio/outcome/fn/readOutcomeSetsFn";
import { McpReadSuggestionError } from "~studio/authoring-mcp/error/McpReadSuggestionError";
import { StudioToolAnnotations } from "~studio/authoring-mcp/constant/StudioToolAnnotations";
import { createItemMutationResultFn } from "~studio/authoring-mcp/fn/createItemMutationResultFn";
import { formatMcpToolCallFn } from "~studio/authoring-mcp/fn/formatMcpToolCallFn";
import { readAuthoringTextResultFn } from "~studio/authoring-mcp/fn/readAuthoringTextResultFn";
import { readItemCollectionResultFn } from "~studio/authoring-mcp/fn/readItemCollectionResultFn";
import { readStaleProjectReadResultFn } from "~studio/authoring-mcp/fn/readStaleProjectReadResultFn";
import { createCatalogInputSchemaFx } from "~studio/authoring-mcp/fx/createCatalogInputSchemaFx";
import { createItemFx } from "~studio/authoring-mcp/fx/createItemFx";
import { deleteItemFx } from "~studio/authoring-mcp/fx/deleteItemFx";
import { notifyProjectChangedFx } from "~studio/authoring-mcp/fx/notifyProjectChangedFx";
import { parseToolInputJsonFx } from "~studio/authoring-mcp/fx/parseToolInputJsonFx";
import { readItemDeleteImpactFx } from "~studio/authoring-mcp/fx/readItemDeleteImpactFx";
import { resolveSchemaIdFx } from "~studio/authoring-mcp/fx/resolveSchemaIdFx";
import { CreateItemInputSchema } from "~studio/authoring-mcp/schema/CreateItemInputSchema";
import { EditItemsInputSchema } from "~studio/authoring-mcp/schema/EditItemsInputSchema";
import { ItemCollectionInputSchema } from "~studio/authoring-mcp/schema/ItemCollectionInputSchema";
import type { ItemCollectionSectionSchema } from "~studio/authoring-mcp/schema/ItemCollectionSectionSchema";
// Register the output-only receipt for schema discovery; no tool input imports it.
import "~studio/authoring-mcp/schema/ItemMutationReceiptSchema";
import type { ItemSectionReadInputSchema } from "~studio/authoring-mcp/schema/ItemSectionReadInputSchema";
import { JsonToolInputSchema } from "~studio/authoring-mcp/schema/JsonToolInputSchema";
import { ProjectDetailTokenSchema } from "~studio/authoring-mcp/schema/ProjectDetailTokenSchema";
import type { StudioMcpConfigTools } from "~studio/authoring-mcp/type/StudioMcpConfigTools";
import { formatDiagnosticPathFn } from "~studio/game-config-diagnostic/fn/formatDiagnosticPathFn";
import { patchItemsFx } from "~studio/item-authoring/fx/patchItemsFx";
import { searchFn } from "~studio/item-authoring/fn/searchFn";
import type { ProjectPayloadSchema } from "~studio/project-authoring/schema/ProjectPayloadSchema";

const ItemReadInputSchema = z
	.object({
		token: ProjectDetailTokenSchema,
		collection: ItemCollectionInputSchema.pick({
			query: true,
			limit: true,
		})
			.optional()
			.describe("Original collection filters and limit for a stale Read restart."),
		itemUid: IdSchema.describe("The exact item UID returned by item_collection."),
		fields: z
			.array(ItemSchema.keyof())
			.min(1)
			.optional()
			.describe(
				"JSON only: select exact top-level authored fields. Omitted fields returns the complete Item. The JSON fields array explicitly marks a projection; A projection is not a complete Item; preserve selected nested values when preparing patches.",
			),
		format: z.enum([
			"text",
			"json",
		]),
	})
	.strict()
	.refine(({ fields, format }) => fields === undefined || format === "json", {
		path: [
			"fields",
		],
		message: "fields requires format: json.",
	})
	.meta({
		$id: "urn:serakki:schema:mcp:item-read-input",
		title: "Item read tool input",
		description: "Read an Item overview or its complete canonical configuration.",
	});

const ItemsJsonInputSchema = z
	.object({
		itemUids: z
			.array(IdSchema)
			.min(1)
			.refine(
				(itemUids) => new Set(itemUids).size <= 50,
				"Request at most 50 unique item UIDs.",
			)
			.describe(
				"Up to 50 unique item UIDs; duplicate IDs are read only once, in request order.",
			),
	})
	.strict()
	.meta({
		$id: "urn:serakki:schema:mcp:items-json-input",
		title: "Item configurations tool input",
		description: "Read canonical item configurations from one accepted project publication.",
	});

const ItemDeleteImpactInputSchema = z
	.object({
		itemUid: IdSchema.describe("The exact item UID."),
	})
	.strict()
	.meta({
		$id: "urn:serakki:schema:mcp:item-delete-impact-input",
		title: "Item delete impact tool input",
		description: "The item whose deletion impact should be inspected.",
	});

const DeleteItemInputSchema = z
	.object({
		itemUid: IdSchema.describe("The exact item UID inspected by item_delete_impact."),
		token: OpaqueIdSchema,
		force: z
			.boolean()
			.default(false)
			.describe("False performs a safe delete; true applies the previewed cleanup."),
	})
	.strict()
	.meta({
		$id: "urn:serakki:schema:mcp:delete-item-input",
		title: "Delete item tool input",
		description: "A token-guarded safe or forced item deletion request.",
	});

/** Admit exact stored identities before any single-item projection. */
const readItemFx = Effect.fn("readMcpItemFx")(function* (
	project: ProjectPayloadSchema.Type & {
		readonly token: string;
	},
	itemUid: number,
	format: "text" | "json",
) {
	const item = project.config.itemById.get(itemUid);
	if (item !== undefined) return item;
	const items = Array.from(project.config.itemById.values()).sort((left, right) =>
		Order.String(left.title, right.title),
	);
	const suggestions = searchFn(items, String(itemUid))
		.slice(0, 3)
		.map(({ title, uid }) => ({
			uid,
			title,
			read: {
				name: "item_read",
				arguments: {
					itemUid: uid,
					format,
					token: project.token,
				},
			},
		}));
	const message = `Item ${readSingleLineValueFn(itemUid)} does not exist in the open project.`;
	if (suggestions.length === 0) return yield* Effect.fail(new Error(message));
	const hint = suggestions.map(
		({ title, read }) =>
			`- ${escapeJsonLineSeparatorsFn(JSON.stringify(title))} — ${formatMcpToolCallFn(read)}`,
	);
	return yield* Effect.fail(
		new McpReadSuggestionError({
			message: `${message}\nDid you mean:\n${hint.join("\n")}`,
			reads: suggestions.map(({ read }) => read),
			matches: suggestions.map(({ uid, title }) => ({
				uid,
				title,
			})),
		}),
	);
});

const readItemSectionsFn = (item: ItemSchema.Type, token: string) => {
	const sections: Array<{
		label: string;
		summary: string | number;
		read:
			| {
					name: "item_section_read";
					arguments: ItemSectionReadInputSchema.Type;
			  }
			| {
					name: "item_read";
					arguments: z.output<typeof ItemReadInputSchema>;
			  };
	}> = [];
	const addCollectionFn = (
		label: string,
		section: ItemCollectionSectionSchema.Type,
		summary: string | number | undefined,
	) => {
		if (summary === undefined) return;
		sections.push({
			label,
			summary,
			read: {
				name: "item_section_read",
				arguments: {
					itemUid: item.uid,
					token,
					section,
					view: "index",
				},
			},
		});
	};
	const formatCountFn = (count: number, noun: string) =>
		`${count} ${noun}${count === 1 ? "" : "s"}`;
	const formatLineCountFn = (count: number | undefined) =>
		count === undefined ? undefined : formatCountFn(count, "Line");

	addCollectionFn("Initial Counters", "counters", item.counters?.length || undefined);
	addCollectionFn("Conditions", "conditions", item.conditions.length || undefined);
	addCollectionFn(
		"Production",
		"production.lines",
		formatLineCountFn(item.production?.lines.length),
	);
	addCollectionFn(
		"Intervals",
		"interval",
		item.interval === undefined ? undefined : formatCountFn(item.interval.length, "Interval"),
	);

	if (item.interactions !== undefined) {
		sections.push({
			label: "Apply/Receive",
			summary: `${formatCountFn(item.interactions.length, "rule")}, ${formatCountFn(
				readInteractionOutcomeEntriesFn(item).reduce(
					(count, { outcome }) =>
						count +
						readOutcomeSetsFn(outcome).flatMap((set) =>
							readOutcomeRollsFn(set).flatMap(({ outcome }) => outcome),
						).length,
					0,
				),
				"direct Outcome",
			)}`,
			read: {
				name: "item_read",
				arguments: {
					itemUid: item.uid,
					token,
					format: "json",
				},
			},
		});
	}
	return sections;
};

const readItemDetailResultFx = Effect.fn("readItemDetailResultFx")(
	(
		project: ProjectPayloadSchema.Type & {
			readonly token: string;
		},
		itemUid: number,
	) =>
		Effect.gen(function* () {
			const item = yield* readItemFx(project, itemUid, "text");
			const sections = readItemSectionsFn(item, project.token);
			const text = [
				`Item: ${readSingleLineValueFn(item.title)}`,
				`Token: ${project.token}`,
				`UID: ${readSingleLineValueFn(item.uid)}`,
				`UI: ${item.ui}`,
				`Groups: ${(item.groups ?? []).map((group) => escapeJsonLineSeparatorsFn(JSON.stringify(group))).join(", ") || "none"}`,
				...(sections.length === 0
					? [
							"Authored sections: none",
						]
					: [
							"Authored sections:",
							...sections.map(
								({ label, summary, read }) =>
									`- ${label}: ${summary} — ${read.name}(${escapeJsonLineSeparatorsFn(JSON.stringify(read.arguments))})`,
							),
						]),
				...(item.description === undefined
					? []
					: [
							"Description:",
							...item.description
								.split(/\r\n|[\r\n\v\f\u001c-\u001e\u0085\u2028\u2029]/u)
								.map((line) => `  ${line}`),
						]),
			].join("\n");
			return readAuthoringTextResultFn(text, project.token, {
				reads: sections.map(({ read }) => read),
				matches: sections.map(({ label, summary }) => ({
					label,
					summary,
				})),
			});
		}),
);

const readItemJsonFx = Effect.fn("readItemJsonFx")(
	(
		project: ProjectPayloadSchema.Type & {
			readonly token: string;
		},
		itemUid: number,
		fields?: readonly (keyof ItemSchema.Type)[],
	) =>
		Effect.gen(function* () {
			const item = yield* readItemFx(project, itemUid, "json");
			return readAuthoringTextResultFn(
				JSON.stringify({
					token: project.token,
					fields,
					item:
						fields === undefined
							? item
							: Object.fromEntries(
									fields
										.filter((field) => Object.hasOwn(item, field))
										.map((field) => [
											field,
											item[field],
										]),
								),
				}),
				project.token,
			);
		}),
);

const readItemsJsonFn = (
	project: ProjectPayloadSchema.Type & {
		readonly token: string;
	},
	itemUids: ReadonlyArray<number>,
) => {
	const uniqueItemUids = [
		...new Set(itemUids),
	];
	const text = JSON.stringify({
		token: project.token,
		items: uniqueItemUids.flatMap((itemUid) => {
			const item = project.config.itemById.get(itemUid);
			return item === undefined
				? []
				: [
						item,
					];
		}),
		missingItemUids: uniqueItemUids.filter((itemUid) => !project.config.itemById.has(itemUid)),
	});
	return readAuthoringTextResultFn(text, project.token);
};

const formatListFn = (values: ReadonlyArray<string>) =>
	values.length === 0 ? "none" : values.join(", ");

const readItemDeleteImpactResultFx = Effect.fn("readItemDeleteImpactResultFx")(function* (
	project: ProjectPayloadSchema.Type & {
		readonly token: string;
	},
	itemUid: number,
) {
	const { blockers, impact, item, forceDeleteError } = yield* readItemDeleteImpactFx(
		project,
		itemUid,
	);
	const lines = [
		"Item delete impact",
		`UID: ${readSingleLineValueFn(item.uid)}`,
		`Token: ${project.token}`,
		`References: ${blockers.length}`,
		`Safe delete: ${blockers.length === 0 ? "yes" : "no"}`,
	];
	if (blockers.length > 0) {
		lines.push("Reference paths:");
		for (const blocker of blockers) {
			const label = blocker.forceDeletable ? "force cleanup" : "blocks force delete";
			const path = formatDiagnosticPathFn(blocker.path);
			lines.push(`- [${label}] ${path}: ${readSingleLineValueFn(blocker.message)}`);
		}
	}
	if (impact === null) {
		lines.push(
			`Force delete unavailable: ${readSingleLineValueFn(forceDeleteError ?? "Resolve references before deleting.")}`,
		);
	} else {
		lines.push(
			"Force cleanup:",
			`- Lines removed: ${formatListFn(impact.removedLines.map(({ ownerItemUid, lineUid }) => `${readSingleLineValueFn(ownerItemUid)}/${readSingleLineValueFn(lineUid)}`))}`,
			`- Interaction rules removed: ${formatListFn(impact.removedInteractionRules.map(({ ownerItemUid, ruleNumber }) => `${readSingleLineValueFn(ownerItemUid)}#${ruleNumber}`))}`,
			`- Interaction Outputs removed: ${formatListFn(impact.removedInteractionBranches.map(({ ownerItemUid, ruleNumber, branch }) => `${readSingleLineValueFn(ownerItemUid)}#${ruleNumber}/${branch === "dragged" ? "dragged" : "target"}`))}`,
			`- Interval Outputs cleared: ${formatListFn(impact.clearedIntervalOutputs.map(readSingleLineValueFn))}`,
			...impact.removedSpaceEntries.map(
				(space) =>
					`- Space ${readSingleLineValueFn(space.title)} (${readSingleLineValueFn(space.spaceUid)}): ${space.count} placements removed`,
			),
		);
	}
	return readAuthoringTextResultFn(lines.join("\n"), project.token, {
		references: blockers,
	});
});

/** Item discovery, reads, creation, patches and impact-guarded deletion on the open project. */
export const registerItemToolsFx = Effect.fn("registerItemToolsFx")(function* ({
	server,
	readProjectFx,
	writeProjectFx,
	notifyProjectChangedFn,
	runToolFn,
}: Pick<
	StudioMcpConfigTools,
	"server" | "readProjectFx" | "writeProjectFx" | "notifyProjectChangedFn" | "runToolFn"
>) {
	{
		const schemaId = yield* resolveSchemaIdFx(CreateItemInputSchema);
		server.registerTool(
			"create_item",
			{
				annotations: StudioToolAnnotations.create,
				description: `Create a saved Item with generated Item UID and Studio defaults. Supply an explicit UID for every owned Line. Action interface or activation requires exactly one Production recipe. Input schema: ${JSON.stringify(schemaId)}.`,
				inputSchema: yield* createCatalogInputSchemaFx(JsonToolInputSchema),
			},
			async ({ input }) =>
				runToolFn(
					parseToolInputJsonFx(input, CreateItemInputSchema).pipe(
						Effect.flatMap((decodedInput) =>
							writeProjectFx(decodedInput.token, (project) =>
								createItemFx({
									input: decodedInput,
									notifyProjectChangedFn,
									project,
								}),
							),
						),
					),
				),
		);
	}
	server.registerTool(
		"edit_items",
		{
			annotations: StudioToolAnnotations.guardedReplace,
			description: `Patch 1–20 distinct Items with one token, commit and Board reset. Invalid/stale input writes nothing; filesystem commit is best-effort. Input schema: ${JSON.stringify(yield* resolveSchemaIdFx(EditItemsInputSchema))}.`,
			inputSchema: yield* createCatalogInputSchemaFx(JsonToolInputSchema),
		},
		async ({ input }) =>
			runToolFn(
				Effect.gen(function* () {
					const decoded = yield* parseToolInputJsonFx(input, EditItemsInputSchema);
					return yield* writeProjectFx(decoded.token, (project) =>
						Effect.gen(function* () {
							yield* patchItemsFx({
								items: decoded.items,
								revision: project.revision,
								project,
							});
							yield* notifyProjectChangedFx(
								notifyProjectChangedFn,
								project.projectId,
							);
							return createItemMutationResultFn({
								itemUids: decoded.items.map(({ itemUid }) => itemUid),
								text: [
									`Edited ${decoded.items.length} items.`,

									...decoded.items.map(
										({ itemUid, patch }, index) =>
											`${index + 1}. ${itemUid}: ${Object.keys(patch).sort().join(", ")}`,
									),
								].join("\n"),
							});
						}),
					);
				}),
			),
	);
	server.registerTool(
		"item_collection",
		{
			annotations: StudioToolAnnotations.readOnly,
			description:
				"Discover paged Item identities and exact text item_read calls in structuredContent. response:full adds previews, selection facts and complete JSON read calls. Use structuredContent.reads for details, or previous/continue for adjacent result pages. Studio fuzzy search uses complete descriptions.",
			inputSchema: yield* createCatalogInputSchemaFx(ItemCollectionInputSchema),
		},
		async (input) =>
			runToolFn(
				readProjectFx().pipe(
					Effect.map((project) => readItemCollectionResultFn(project, input)),
				),
			),
	);
	server.registerTool(
		"item_read",
		{
			annotations: StudioToolAnnotations.readOnly,
			description:
				"Read one Item and token. Text lists authored sections, Line counts and calls for collection indexes. Pass entries from structuredContent.reads directly to callTool. JSON returns the complete Item configuration unless fields explicitly selects top-level fields. Use fields for appearance and item_section_read for individual Lines. An unknown UID fails and can suggest up to three exact item_read calls.",
			inputSchema: yield* createCatalogInputSchemaFx(ItemReadInputSchema),
		},
		async ({ itemUid, format, token, collection, fields }) =>
			runToolFn(
				readProjectFx().pipe(
					Effect.flatMap((project): Effect.Effect<string | CallToolResult, Error> => {
						const stale = readStaleProjectReadResultFn(token, project.token, {
							name: "item_collection",
							arguments:
								collection === undefined
									? {
											query: itemUid,
										}
									: {
											...collection,
											page: 1,
										},
						});
						if (stale !== undefined) return Effect.succeed(stale);
						return format === "json"
							? readItemJsonFx(project, itemUid, fields)
							: readItemDetailResultFx(project, itemUid);
					}),
				),
			),
	);
	server.registerTool(
		"items_json",
		{
			description:
				"Read selected complete Items from one publication: {token,items,missingItemUids}. Deduplicates IDs in first-request order; use the token for writes.",
			inputSchema: yield* createCatalogInputSchemaFx(ItemsJsonInputSchema),
			annotations: StudioToolAnnotations.readOnly,
		},
		async ({ itemUids }) =>
			runToolFn(
				readProjectFx().pipe(Effect.map((project) => readItemsJsonFn(project, itemUids))),
			),
	);
	server.registerTool(
		"item_delete_impact",
		{
			annotations: StudioToolAnnotations.readOnly,
			description:
				"Preview safe-deletion blockers and force cleanup. Read exact reference paths and forceDeletable flags in structuredContent.references. Read immediately before delete_item and copy its token.",
			inputSchema: yield* createCatalogInputSchemaFx(ItemDeleteImpactInputSchema),
		},
		async ({ itemUid }) =>
			runToolFn(
				readProjectFx().pipe(
					Effect.flatMap((project) => readItemDeleteImpactResultFx(project, itemUid)),
				),
			),
	);
	server.registerTool(
		"delete_item",
		{
			annotations: StudioToolAnnotations.guardedReplace,
			description:
				"Delete with the token from item_delete_impact. Safe mode rejects references; force removes the previewed referencing structures in one best-effort project write.",
			inputSchema: yield* createCatalogInputSchemaFx(DeleteItemInputSchema),
		},
		async ({ force, itemUid, token }) =>
			runToolFn(
				writeProjectFx(token, (project, repository) =>
					deleteItemFx({
						force,
						itemUid,
						notifyProjectChangedFn,
						project,
						repository,
					}),
				),
			),
	);
}, Effect.uninterruptible);
