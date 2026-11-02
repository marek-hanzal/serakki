import { Effect } from "effect";
import { match, P } from "ts-pattern";
import { z } from "zod";
import { StudioToolAnnotations } from "~/authoring-mcp/constant/StudioToolAnnotations";
import { createCatalogInputSchemaFx } from "~/authoring-mcp/fx/createCatalogInputSchemaFx";
import { resolveSchemaIdFx } from "~/authoring-mcp/fx/resolveSchemaIdFx";
import { parseToolInputJsonFx } from "~/authoring-mcp/fx/parseToolInputJsonFx";
import { editItemSectionsFx } from "~/authoring-mcp/fx/editItemSectionsFx";
import { readItemSectionFn } from "~/authoring-mcp/fn/readItemSectionFn";
import { EditItemSectionsInputSchema } from "~/authoring-mcp/schema/EditItemSectionsInputSchema";
import { ItemSectionReadInputSchema } from "~/authoring-mcp/schema/ItemSectionReadInputSchema";
import { JsonToolInputSchema } from "~/authoring-mcp/schema/JsonToolInputSchema";
import type { StudioMcpConfigTools } from "~/authoring-mcp/type/StudioMcpConfigTools";
import { ProjectOperationError } from "~/project-authoring/error/ProjectOperationError";
import "~/authoring-mcp/schema/ItemSectionMutationReceiptSchema";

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
					uid: P.string,
				},
			},
			(op) => `${op.section} ${op.value.uid}`,
		)
		.with(
			{
				section: P.string,
				value: {
					lineUid: P.string,
				},
			},
			(op) => `${op.section} ${op.value.lineUid}`,
		)
		.with(
			{
				section: P.string,
				uid: P.string,
			},
			(op) => `${op.section} ${op.uid}`,
		)
		.with(
			{
				lineUid: P.string,
			},
			(op) => `lines ${op.lineUid}`,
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
	const details = parsed.error.issues.slice(0, 3).map((issue) => {
		const index = typeof issue.path[1] === "number" ? issue.path[1] : undefined;
		return `${index === undefined ? "input" : `operation ${index + 1} (${readAddressFn(decoded.operations[index])})`}; ${issue.path.join(".")}: ${issue.message}`;
	});
	return yield* Effect.fail(
		new ProjectOperationError({
			reason: "invalid-item",
			message: `Item ${decoded.itemUid}: ${details.join("; ")}${parsed.error.issues.length > 3 ? `; ${parsed.error.issues.length - 3} more issue(s)` : ""}`,
		}),
	);
});

/** Small saved-authoring reads and one bounded local transaction, sharing repository settlement. */
export const registerItemSectionToolsFx = Effect.fn("registerItemSectionToolsFx")(function* ({
	server,
	readProjectFx,
	runToolFn,
	notifyProjectChangedFn,
}: StudioMcpConfigTools) {
	server.registerTool(
		"item_section_read",
		{
			annotations: StudioToolAnnotations.readOnly,
			description:
				"Read one Item section or one exact local definition as compact JSON {itemUid,revision,section,uid?,value}. No unrelated fields or peer definitions for a UID read. Sections: moves, counters, ruleSets, conditions, influences, reactions, production, production.lines, interval, interval.lines, lifetime, lifetime.lines. An absent optional section is null; an unknown UID fails. Use item_line_json for standalone Lines, edit_item_sections for focused edits.",
			inputSchema: yield* createCatalogInputSchemaFx(ItemSectionReadInputSchema),
		},
		async (input) =>
			runToolFn(
				Effect.gen(function* () {
					const project = yield* readProjectFx();
					const item = project.config.itemById.get(input.itemUid);
					const failFx = (message: string) =>
						Effect.fail(
							new ProjectOperationError({
								reason: "invalid-item",
								message: `Item ${input.itemUid}, ${input.section}${input.uid === undefined ? "" : ` ${input.uid}`}: ${message}`,
							}),
						);
					if (item === undefined) return yield* failFx("Item does not exist.");
					const value = readItemSectionFn(item, input.section);
					if (input.uid !== undefined) {
						if (!Array.isArray(value))
							return yield* failFx(
								"Select a collection section containing this UID.",
							);
						const definition = value.find((entry) =>
							match(entry)
								.with(
									{
										uid: P.string,
									},
									(entry) => entry.uid === input.uid,
								)
								.otherwise((entry) => entry.lineUid === input.uid),
						);
						if (definition === undefined)
							return yield* failFx("Definition does not exist in this Item section.");
						return JSON.stringify({
							...input,
							revision: project.revision,
							value: definition,
						});
					}
					return JSON.stringify({
						...input,
						revision: project.revision,
						value: value ?? null,
					});
				}),
			),
	);
	server.registerTool(
		"edit_item_sections",
		{
			annotations: StudioToolAnnotations.guardedReplace,
			description: `Edit 1–20 related sections/definitions on one exact Item at one revision. Create/replace a complete definition, delete, order, configure a capability scalar, clear a capability, or bind-line enable/disable. Peers and unaddressed fields stay. Caller supplies stable create UIDs for same-batch references. Only the final candidate validates and commits; stale/invalid input writes nothing. One project invalidation, normal autosave, compact identity receipt. Standalone Line edits use existing Line tools. Input schema ${JSON.stringify(yield* resolveSchemaIdFx(EditItemSectionsInputSchema))}; receipt urn:serakki:schema:mcp:item-section-mutation-receipt.`,
			inputSchema: yield* createCatalogInputSchemaFx(JsonToolInputSchema),
		},
		async ({ input }) =>
			runToolFn(
				Effect.gen(function* () {
					const decoded = yield* decodeFx(input);
					const project = yield* readProjectFx();
					return yield* editItemSectionsFx({
						input: decoded,
						project,
						notifyProjectChangedFn,
					});
				}),
			),
	);
}, Effect.uninterruptible);
