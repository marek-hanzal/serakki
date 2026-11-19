import { readAuthoringTextResultFn } from "~studio/authoring-mcp/fn/readAuthoringTextResultFn";
import { readStaleProjectReadResultFn } from "~studio/authoring-mcp/fn/readStaleProjectReadResultFn";
import { readSingleLineValueFn } from "~/game-config-diagnostic/fn/readSingleLineValueFn";
import { Effect } from "effect";
import { match, P } from "ts-pattern";
import { z } from "zod";
import { StudioToolAnnotations } from "~studio/authoring-mcp/constant/StudioToolAnnotations";
import { createCatalogInputSchemaFx } from "~studio/authoring-mcp/fx/createCatalogInputSchemaFx";
import { resolveSchemaIdFx } from "~studio/authoring-mcp/fx/resolveSchemaIdFx";
import { parseToolInputJsonFx } from "~studio/authoring-mcp/fx/parseToolInputJsonFx";
import type { createMcpEvidenceFx } from "~studio/authoring-mcp/fx/createMcpEvidenceFx";
import { editItemSectionsFx } from "~studio/authoring-mcp/fx/editItemSectionsFx";
import { createMcpInputValidationErrorFn } from "~studio/authoring-mcp/fn/createMcpInputValidationErrorFn";
import { readItemSectionFn } from "~studio/authoring-mcp/fn/readItemSectionFn";
import { EditItemSectionsInputSchema } from "~studio/authoring-mcp/schema/EditItemSectionsInputSchema";
import { ItemSectionReadInputSchema } from "~studio/authoring-mcp/schema/ItemSectionReadInputSchema";
import { JsonToolInputSchema } from "~studio/authoring-mcp/schema/JsonToolInputSchema";
import type { StudioMcpConfigTools } from "~studio/authoring-mcp/type/StudioMcpConfigTools";
import { ProjectOperationError } from "~studio/project-authoring/error/ProjectOperationError";
import "~studio/authoring-mcp/schema/ItemSectionMutationReceiptSchema";

// Decode the bounded transport once before canonical parsing so a malformed value
// still reports its exact authoring address, rather than only an array index.
const envelope = z.strictObject({
	...EditItemSectionsInputSchema.shape,
	operations: z.array(z.unknown()).min(1).max(20),
});

const readAddressFn = (operation: unknown): string =>
	match(operation)
		.with(
			{
				section: P.string,
				value: {
					uid: P.number,
				},
			},
			(op) => `${op.section} ${op.value.uid}`,
		)
		.with(
			{
				section: P.string,
				uid: P.number,
			},
			(op) => `${op.section} ${op.uid}`,
		)
		.with(
			{
				section: P.string,
			},
			(op) => op.section,
		)
		.otherwise(() => "unknown section/identity");

const decodeFx = Effect.fn("decodeItemSectionEditsFx")(function* (input: string) {
	const decoded = yield* parseToolInputJsonFx(input, envelope);
	const parsed = EditItemSectionsInputSchema.safeParse(decoded);
	if (parsed.success) return parsed.data;
	return yield* createMcpInputValidationErrorFn(parsed.error, (path) => {
		const index = typeof path[1] === "number" ? path[1] : undefined;
		const address =
			index === undefined
				? "input"
				: `operation ${index + 1} (${readAddressFn(decoded.operations[index])})`;
		return `Item ${decoded.itemUid}: ${address}`;
	});
});

/** Small saved-authoring reads and one bounded local transaction, sharing repository settlement. */
export const registerItemSectionToolsFx = Effect.fn("registerItemSectionToolsFx")(function* ({
	server,
	readProjectFx,
	writeProjectFx,
	runToolFn,
	notifyProjectChangedFn,
	recipeEdits,
	readProjectContextEpochFn,
}: StudioMcpConfigTools & {
	readonly recipeEdits: createMcpEvidenceFx.Output;
	readonly readProjectContextEpochFn: () => number;
}) {
	yield* recipeEdits.registerFx(server);
	server.registerTool(
		"item_section_read",
		{
			annotations: StudioToolAnnotations.readOnly,
			description:
				"Read one Item section or an exact local definition as compact JSON {itemUid,token,section,uid?,value}. Use view:index without uid to list only {uid,title} in authored order for a collection. Pass structuredContent.reads entries to callTool to open exact definitions. Sections: counters, conditions, production, production.lines, interval. An absent optional section is null or an empty index. Use edit_item_sections for focused edits.",
			inputSchema: yield* createCatalogInputSchemaFx(ItemSectionReadInputSchema),
		},
		async (input) =>
			runToolFn(
				Effect.gen(function* () {
					const project = yield* readProjectFx();
					const stale = readStaleProjectReadResultFn(input.token, project.token, {
						name: "item_collection",
						arguments: {
							query: String(input.itemUid),
						},
					});
					if (stale !== undefined) return stale;
					const item = project.config.itemById.get(input.itemUid);
					const failFx = (message: string) =>
						Effect.fail(
							new ProjectOperationError({
								reason: "invalid-item",
								message: `Item ${readSingleLineValueFn(input.itemUid)}, ${input.section}${input.uid === undefined ? "" : ` ${readSingleLineValueFn(input.uid)}`}: ${message}`,
							}),
						);
					if (item === undefined) return yield* failFx("Item does not exist.");
					const value = readItemSectionFn(item, input.section);
					if (input.view === "index") {
						const index = match(value)
							.with(
								P.array({
									uid: P.number,
									intervalMs: P.number,
								}),
								(entries) =>
									entries.map(({ uid, intervalMs }) => ({
										uid,
										title: `Every ${intervalMs / 1000} s`,
									})),
							)
							.with(
								P.array({
									uid: P.number,
									title: P.string,
								}),
								(entries) =>
									entries.map(({ uid, title }) => ({
										uid,
										title,
									})),
							)
							.with(
								P.array({
									uid: P.number,
								}),
								(entries) =>
									entries.map(({ uid }) => ({
										uid,
										title:
											project.config.counters.find(
												(counter) => counter.uid === uid,
											)?.title ?? String(uid),
									})),
							)
							.otherwise(() => []);
						const text = JSON.stringify({
							...input,
							token: project.token,
							value: index,
						});
						return readAuthoringTextResultFn(text, project.token, {
							matches: index,
							...(index.length === 0
								? {}
								: {
										reads: index.map(({ uid }) => ({
											name: "item_section_read",
											arguments: {
												token: project.token,
												itemUid: input.itemUid,
												section: input.section,
												uid,
											},
										})),
									}),
						});
					}
					if (input.uid !== undefined) {
						if (!Array.isArray(value))
							return yield* failFx(
								"Select a collection section containing this UID.",
							);
						const definition = value.find((entry) => entry.uid === input.uid);
						if (definition === undefined)
							return yield* failFx("Definition does not exist in this Item section.");
						return readAuthoringTextResultFn(
							JSON.stringify({
								...input,
								token: project.token,
								value: definition,
							}),
							project.token,
						);
					}
					return readAuthoringTextResultFn(
						JSON.stringify({
							...input,
							token: project.token,
							value: value ?? null,
						}),
						project.token,
					);
				}),
			),
	);
	server.registerTool(
		"edit_item_sections",
		{
			annotations: StudioToolAnnotations.guardedReplace,
			description: `Edit 1–20 related sections/definitions on one exact Item using the token returned by item_section_read or a write receipt. Create/replace a complete definition, delete, order, configure a capability scalar, or clear a capability. Availability belongs to a Production or weighted candidate value; omit it in a replacement to clear it. Peers and unaddressed fields stay. Caller supplies stable create UIDs for same-batch references. Only the final candidate validates and commits; stale/invalid input writes nothing. One project invalidation, normal autosave, compact identity receipt. Set publishEvidence:true for one production.lines replacement to capture the committed before/after recipe as structuredContent.evidenceUri. Input schema ${JSON.stringify(yield* resolveSchemaIdFx(EditItemSectionsInputSchema))}; receipt urn:serakki:schema:mcp:item-section-mutation-receipt.`,
			inputSchema: yield* createCatalogInputSchemaFx(JsonToolInputSchema),
		},
		async ({ input }) =>
			runToolFn(
				Effect.gen(function* () {
					const decoded = yield* decodeFx(input);
					const epoch = readProjectContextEpochFn();
					return yield* writeProjectFx(decoded.token, (project) =>
						editItemSectionsFx({
							input: decoded,
							project,
							notifyProjectChangedFn,
							publishEvidenceFx: recipeEdits.publishFx,
							epoch,
						}),
					);
				}),
			),
	);
}, Effect.uninterruptible);
