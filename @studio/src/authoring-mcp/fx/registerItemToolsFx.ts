// long-file: 347 lines; one Item tool family: discovery, batch reads, creation, edits and impact-guarded deletion share registration, input admission and the read and write owners.
import { Effect } from "effect";
import { match, P } from "ts-pattern";
import { z } from "zod";
import { readSingleLineValueFn } from "~studio/single-line-text/fn/readSingleLineValueFn";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { OpaqueIdSchema } from "~/game-value/schema/OpaqueIdSchema";
import { StudioToolAnnotations } from "~studio/authoring-mcp/constant/StudioToolAnnotations";
import { createItemMutationReceiptFn } from "~studio/authoring-mcp/fn/createItemMutationReceiptFn";
import { readMcpJsonResultFn } from "~studio/authoring-mcp/fn/readMcpJsonResultFn";
import { readItemCollectionResultFn } from "~studio/authoring-mcp/fn/readItemCollectionResultFn";
import { createCatalogInputSchemaFx } from "~studio/authoring-mcp/fx/createCatalogInputSchemaFx";
import { createItemFx } from "~studio/authoring-mcp/fx/createItemFx";
import { deleteItemFx } from "~studio/authoring-mcp/fx/deleteItemFx";
import { notifyProjectChangedFx } from "~studio/authoring-mcp/fx/notifyProjectChangedFx";
import { parseToolInputJsonFx } from "~studio/authoring-mcp/fx/parseToolInputJsonFx";
import { readItemDeleteImpactFx } from "~studio/authoring-mcp/fx/readItemDeleteImpactFx";
import { readItemResultFx } from "~studio/authoring-mcp/fx/readItemResultFx";
import { resolveSchemaIdFx } from "~studio/authoring-mcp/fx/resolveSchemaIdFx";
import { CreateItemInputSchema } from "~studio/authoring-mcp/schema/CreateItemInputSchema";
import { EditItemsInputSchema } from "~studio/authoring-mcp/schema/EditItemsInputSchema";
import { ItemCollectionInputSchema } from "~studio/authoring-mcp/schema/ItemCollectionInputSchema";
import { ItemReadInputSchema } from "~studio/authoring-mcp/schema/ItemReadInputSchema";
// Register the output-only receipt for schema discovery; no tool input imports it.
import "~studio/authoring-mcp/schema/ItemMutationReceiptSchema";
import { JsonToolInputSchema } from "~studio/authoring-mcp/schema/JsonToolInputSchema";
import type { StudioMcpConfigTools } from "~studio/authoring-mcp/type/StudioMcpConfigTools";
import { patchItemsFx } from "~studio/item-authoring/fx/patchItemsFx";
import type { ProjectPayloadSchema } from "~studio/project-authoring/schema/ProjectPayloadSchema";

/** Names the Item and entry edit of an input issue from the decoded JSON, never only array positions. */
const readEditItemsIssueContextFn = (decoded: unknown, path: readonly (string | number)[]) => {
	const [field, itemIndex, child, editIndex] = path;
	if (field !== "items" || typeof itemIndex !== "number") return undefined;
	const entry = match(decoded)
		.with(
			{
				items: P.array(),
			},
			({ items }) => items[itemIndex],
		)
		.otherwise(() => undefined);
	const item = match(entry)
		.with(
			{
				itemUid: P.number,
			},
			({ itemUid }) => `Item ${itemUid}`,
		)
		.otherwise(() => `items[${itemIndex}]`);
	if (child !== "edits" || typeof editIndex !== "number") return item;
	const edit = match(entry)
		.with(
			{
				edits: P.array(),
			},
			({ edits }) => edits[editIndex],
		)
		.otherwise(() => undefined);
	const address = match(edit)
		.with(
			{
				operation: P.string,
				at: P.string,
				value: {
					uid: P.number,
				},
			},
			({ operation, at, value }) => [
				operation,
				at,
				value.uid,
			],
		)
		.with(
			{
				operation: P.string,
				at: P.string,
				uid: P.number,
			},
			({ operation, at, uid }) => [
				operation,
				at,
				uid,
			],
		)
		.with(
			{
				operation: P.string,
				at: P.string,
			},
			({ operation, at }) => [
				operation,
				at,
			],
		)
		.otherwise(() => []);
	return `${item}, edits[${editIndex}]${address.length === 0 ? "" : ` (${address.map(readSingleLineValueFn).join(" ")})`}`;
};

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

const readItemsJsonFn = (
	project: ProjectPayloadSchema.Type & {
		readonly token: string;
	},
	itemUids: ReadonlyArray<number>,
) => {
	const uniqueItemUids = [
		...new Set(itemUids),
	];
	return readMcpJsonResultFn({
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
};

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
	const preview = {
		token: project.token,
		itemUid: item.uid,
		references: blockers,
	};
	if (blockers.length === 0) return readMcpJsonResultFn(preview);
	return readMcpJsonResultFn(
		impact === null
			? {
					...preview,
					forceDeleteError: forceDeleteError ?? "Resolve references before deleting.",
				}
			: {
					...preview,
					forceCleanup: impact,
				},
	);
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
			description: `Change 1–20 distinct Items with one token, commit and Board reset. Each entry has a top-level patch, UID-addressed edits (create, replace, delete or order one counters, conditions, interactions, interval or production.lines entry without resending peers), or both on different fields. Only the final candidate validates; invalid/stale input writes nothing; filesystem commit is best-effort. Receipt {itemUids,token}. Input schema: ${JSON.stringify(yield* resolveSchemaIdFx(EditItemsInputSchema))}.`,
			inputSchema: yield* createCatalogInputSchemaFx(JsonToolInputSchema),
		},
		async ({ input }) =>
			runToolFn(
				Effect.gen(function* () {
					const decoded = yield* parseToolInputJsonFx(
						input,
						EditItemsInputSchema,
						readEditItemsIssueContextFn,
					);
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
							return createItemMutationReceiptFn({
								itemUids: decoded.items.map(({ itemUid }) => itemUid),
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
				"Discover paged Item identities: {token,total,page,totalPages,next?,items:[{uid,title}]}. Pass next directly to callTool for the following page. Studio fuzzy search uses complete descriptions. Read details with item_read or items_json.",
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
				"Read one Item with the token. Without fields or at: summary {token,uid,title,ui,trigger,materialUid,groups?,description?,sections} where sections maps each non-empty authored collection (counters, conditions, production.lines, interval, interactions) to its entry count and omits empty ones. at names one of those collections: alone it returns the index {token,itemUid,at,entries:[{uid,title}]}; with uid only that entry {token,itemUid,at,uid,value}. fields selects top-level authored fields as {token,fields,item}; items_json reads complete Items. An unknown itemUid fails with up to three item_read suggestions; an unknown entry uid fails naming its collection.",
			inputSchema: yield* createCatalogInputSchemaFx(ItemReadInputSchema),
		},
		async (input) =>
			runToolFn(
				readProjectFx().pipe(Effect.flatMap((project) => readItemResultFx(project, input))),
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
				"Preview safe deletion: {token,itemUid,references:[{path,forceDeletable,message}]} plus forceCleanup (what force removes) or forceDeleteError when references exist. Empty references means safe. Read immediately before delete_item and copy its token.",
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
