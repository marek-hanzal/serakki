import { readAuthoringTextResultFn } from "~/authoring-mcp/fn/readAuthoringTextResultFn";
import { readSingleLineValueFn } from "~/game-config-diagnostic/fn/readSingleLineValueFn";
import { formatDiagnosticPathFn } from "~/game-config-diagnostic/fn/formatDiagnosticPathFn";
import type { ProjectPayloadSchema } from "~/project-authoring/schema/ProjectPayloadSchema";
import { createCatalogInputSchemaFx } from "~/authoring-mcp/fx/createCatalogInputSchemaFx";
import { AudioCollectionInputSchema } from "~/authoring-mcp/schema/AudioCollectionInputSchema";
import { readAudioCollectionResultFn } from "~/authoring-mcp/fn/readAudioCollectionResultFn";
import { StudioToolAnnotations } from "~/authoring-mcp/constant/StudioToolAnnotations";
import { formatMcpToolCallFn } from "~/authoring-mcp/fn/formatMcpToolCallFn";
import { readStaleProjectReadResultFn } from "~/authoring-mcp/fn/readStaleProjectReadResultFn";
import { formatVersionFn } from "~/game-version/fn/formatVersionFn";
import type { StudioMcpConfigTools } from "~/authoring-mcp/type/StudioMcpConfigTools";
import { Effect } from "effect";
import { z } from "zod";

import { TitleSchema } from "~/game-value/schema/TitleSchema";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { SizeSchema } from "~/item-location/schema/SizeSchema";
import { deleteItemFx } from "~/authoring-mcp/fx/deleteItemFx";
import { EditProjectInputSchema } from "~/authoring-mcp/schema/EditProjectInputSchema";
import { JsonToolInputSchema } from "~/authoring-mcp/schema/JsonToolInputSchema";
import { editProjectLayoutFx } from "~/authoring-mcp/fx/editProjectLayoutFx";
import { editProjectFx } from "~/authoring-mcp/fx/editProjectFx";
import { parseToolInputJsonFx } from "~/authoring-mcp/fx/parseToolInputJsonFx";
import { readItemDeleteImpactFx } from "~/authoring-mcp/fx/readItemDeleteImpactFx";
import { readProjectValidationFx } from "~/authoring-mcp/fx/readProjectValidationFx";
import { renameItemFx } from "~/authoring-mcp/fx/renameItemFx";
import { resolveSchemaIdFx } from "~/authoring-mcp/fx/resolveSchemaIdFx";
import { updateStartSpaceFx } from "~/authoring-mcp/fx/updateStartSpaceFx";
import { readItemDiagnosticsFn } from "~/game-config-diagnostic/fn/readItemDiagnosticsFn";
import { formatItemDiagnosticsTextFn } from "~/game-config-diagnostic/fn/formatItemDiagnosticsTextFn";
import { commitProjectConfigFx } from "~/authoring-mcp/fx/commitProjectConfigFx";
import { EditMaterialInputSchema } from "~/authoring-mcp/schema/EditMaterialInputSchema";
import { serializeGameConfigFn } from "~/game-config/fn/serializeGameConfigFn";

const McpProjectRevisionSchema = z.number().int().nonnegative().meta({
	id: "McpProjectRevisionSchema",
	description: "The exact project revision returned by the preceding read tool.",
});

const ProjectConfigInputSchema = z
	.object({
		section: EditProjectInputSchema.shape.patch
			.keyof()
			.optional()
			.describe(
				"Read one editable section. Omit to read the complete non-item configuration.",
			),
	})
	.strict()
	.meta({
		$id: "urn:serakki:schema:mcp:project-json-input",
		title: "Project configuration tool input",
		description: "Read all non-item configuration or one editable section.",
	});

const MaterialReadInputSchema = z
	.strictObject({
		materialUid: IdSchema.describe("The exact Material UID."),
	})
	.meta({
		id: "urn:serakki:schema:mcp:material-read-input",
		title: "Read one Material",
		description: "Read one existing Material by its exact UID.",
	});

const readMaterialFx = Effect.fn("readMcpMaterialFx")(function* (
	project: ProjectPayloadSchema.Type,
	materialUid: string,
) {
	const material = project.config.materials.find(({ uid }) => uid === materialUid);
	if (material === undefined)
		return yield* Effect.fail(
			new Error(`Material ${readSingleLineValueFn(materialUid)} does not exist.`),
		);
	return material;
});

const ValidateProjectInputSchema = z
	.object({
		format: z
			.enum([
				"text",
				"json",
			])
			.default("text")
			.describe(
				"Readable text or a JSON report with canonical diagnostics and exact path segments.",
			),
		includeWarnings: z
			.boolean()
			.default(false)
			.describe(
				"Include advisory warning details. Error details and both counts are always returned; true can produce a large response.",
			),
	})
	.strict()
	.meta({
		$id: "urn:serakki:schema:mcp:validate-project-input",
		title: "Validate project tool input",
		description:
			"Defaults to error details and error/warning counts. Opt into advisory warning details only for a targeted review.",
	});

const RenameItemInputSchema = z
	.object({
		itemUid: IdSchema.describe("The current exact item UID."),
		title: TitleSchema,
		token: IdSchema,
	})
	.strict()
	.meta({
		$id: "urn:serakki:schema:mcp:rename-item-input",
		title: "Rename item tool input",
		description: "An item title change with immutable UID and token guard.",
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

const ItemDiagnosticsInputSchema = z
	.object({
		itemUid: IdSchema.describe("The exact Item definition to diagnose."),
		revision: McpProjectRevisionSchema.optional().describe(
			"Optional accepted-revision guard, useful when paging an earlier report.",
		),
		snapshotId: IdSchema.optional().describe(
			"Optional config snapshot returned by this report; pins paging even after same-revision external Refresh.",
		),
		page: z.number().int().min(1).default(1),
		limit: z.number().int().min(1).max(25).default(10),
	})
	.strict()
	.meta({
		$id: "urn:serakki:schema:mcp:item-diagnostics-input",
		title: "Item Diagnostics input",
		description:
			"Read-only, non-blocking authoring advisories from one accepted configuration snapshot, with one-based pagination.",
	});

const readItemDiagnosticsResultFx = Effect.fn("readItemDiagnosticsResultFx")(function* (
	project: ProjectPayloadSchema.Type,
	input: z.output<typeof ItemDiagnosticsInputSchema>,
) {
	const restart = {
		name: "item_diagnostics",
		arguments: {
			itemUid: input.itemUid,
			page: 1,
			limit: input.limit,
		},
	};
	const staleRevision = readStaleProjectReadResultFn(
		input.revision,
		project.revision,
		restart,
		`Diagnostics revision changed: expected ${input.revision}, current ${project.revision}.`,
	);
	if (staleRevision !== undefined) return staleRevision;
	const report = readItemDiagnosticsFn({
		config: project.config,
		projectId: project.projectId,
		revision: project.revision,
		itemUid: input.itemUid,
	});
	if (report === undefined)
		return yield* Effect.fail(
			new Error(`Item ${readSingleLineValueFn(input.itemUid)} does not exist.`),
		);
	const staleSnapshot = readStaleProjectReadResultFn(
		input.snapshotId,
		report.snapshotId,
		restart,
		"Diagnostics configuration snapshot changed.",
	);
	if (staleSnapshot !== undefined) return staleSnapshot;
	const continuation =
		input.page * input.limit < report.findings.length
			? {
					name: "item_diagnostics",
					arguments: {
						itemUid: report.itemUid,
						revision: report.revision,
						snapshotId: report.snapshotId,
						page: input.page + 1,
						limit: input.limit,
					},
				}
			: undefined;
	const reportText = formatItemDiagnosticsTextFn(report, input, "segments");
	const text =
		continuation === undefined
			? reportText
			: `${reportText}\nContinue: ${formatMcpToolCallFn(continuation)}\n`;
	if (new TextEncoder().encode(text).byteLength > 32 * 1024)
		return yield* Effect.fail(
			new Error(
				"Diagnostics page exceeds 32 KiB. Retry with a smaller limit, or export the full text from Studio Diagnostics if one finding is too large.",
			),
		);
	if (continuation === undefined) return text;
	return {
		content: [
			{
				type: "text" as const,
				text,
			},
		],
		structuredContent: {
			continue: continuation,
		},
	};
});

const DeleteItemInputSchema = z
	.object({
		itemUid: IdSchema.describe("The exact item UID inspected by item_delete_impact."),
		token: IdSchema,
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

const EditProjectLayoutInputSchema = z
	.object({
		token: IdSchema,
		defaultSpaceSize: SizeSchema.describe("Default dimensions for newly created Spaces."),
	})
	.strict()
	.meta({
		$id: "urn:serakki:schema:mcp:edit-project-layout-input",
		minProperties: 2,
		title: "Edit project layout tool input",
		description: "A token-pinned patch of the new-Space dimension preset.",
	});

const SetStartSpaceInputSchema = z
	.object({
		token: IdSchema,
		spaceUid: IdSchema,
	})
	.strict()
	.meta({
		$id: "urn:serakki:schema:mcp:set-start-space-input",
		title: "Initialize Space at startup",
		description:
			"Initialize the named global Space at game startup with the current project token.",
	});
const RemoveStartSpaceInputSchema = z
	.object({
		token: IdSchema,
		spaceUid: IdSchema,
	})
	.strict()
	.meta({
		$id: "urn:serakki:schema:mcp:remove-start-space-input",
		title: "Remove Space startup initialization",
		description: "Remove one initial space assignment with the current project token.",
	});

const readProjectConfigResultFn = (
	project: ProjectPayloadSchema.Type & {
		readonly token: string;
	},
	section: z.output<typeof ProjectConfigInputSchema>["section"],
) => {
	const {
		itemById: _items,
		$schema: _schema,
		translations: _translations,
		...config
	} = project.config;
	const text = JSON.stringify({
		projectId: project.projectId,
		token: project.token,
		version: formatVersionFn(project.version),
		config:
			section === undefined
				? config
				: {
						[section]: config[section],
					},
	});
	return readAuthoringTextResultFn(text, project.token);
};

const formatListFn = (values: ReadonlyArray<string>) =>
	values.length === 0 ? "none" : values.join(", ");

const readItemDeleteImpactResultFx = Effect.fn("readItemDeleteImpactResultFx")(function* (
	project: ProjectPayloadSchema.Type & {
		readonly token: string;
	},
	itemUid: string,
) {
	const { blockers, impact, item } = yield* readItemDeleteImpactFx(project, itemUid);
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
		const protectedCount = blockers.filter(({ forceDeletable }) => !forceDeletable).length;
		const references = protectedCount === 1 ? "reference" : "references";
		lines.push(
			`Force delete unavailable. Resolve the ${protectedCount} ${references} marked [blocks force delete], then preview again.`,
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

/** Registers the project lifecycle and destructive gameplay-design tools as one coherent surface. */
// Schema preparation must not split the previously synchronous registration segment.
export const registerGameplayDesignToolsFx = Effect.fn("registerGameplayDesignToolsFx")(function* ({
	notifyProjectChangedFn,
	readProjectFx,
	writeProjectFx,
	runToolFn,
	server,
}: StudioMcpConfigTools) {
	const editProjectInputSchemaId = yield* resolveSchemaIdFx(EditProjectInputSchema);
	const editMaterialInputSchemaId = yield* resolveSchemaIdFx(EditMaterialInputSchema);
	server.registerTool(
		"item_diagnostics",
		{
			annotations: StudioToolAnnotations.readOnly,
			description:
				"Read non-blocking Item authoring advisories as text, with exact sources, remedies and accepted revision. Use structuredContent.continue for the next page and structuredContent.restart on STALE_PROJECT_SNAPSHOT. No Runtime or full Item dump. An empty report is not a gameplay safety proof.",
			inputSchema: yield* createCatalogInputSchemaFx(ItemDiagnosticsInputSchema),
		},
		async (input) =>
			runToolFn(
				readProjectFx().pipe(
					Effect.flatMap((project) => readItemDiagnosticsResultFx(project, input)),
				),
			),
	);
	server.registerTool(
		"audio_collection",
		{
			annotations: StudioToolAnnotations.readOnly,
			description:
				"Find audio resource UIDs and titles with fuzzy search and pagination. Required type: music or sfx. Pass structuredContent.previous or structuredContent.continue directly to callTool.",
			inputSchema: yield* createCatalogInputSchemaFx(AudioCollectionInputSchema),
		},
		async (input) =>
			runToolFn(
				readProjectFx().pipe(
					Effect.map((project) => readAudioCollectionResultFn(project, input)),
				),
			),
	);
	server.registerTool(
		"project_json",
		{
			annotations: StudioToolAnnotations.readOnly,
			description:
				"Read non-item project config and token as JSON, excluding translation dictionaries. Pass section to read one editable section under config. Omit section for the full non-item config. Use export_translations for translated content, material_read for one Material, or item_read and space_read (format json) for focused documents.",
			inputSchema: yield* createCatalogInputSchemaFx(ProjectConfigInputSchema),
		},
		async ({ section }) =>
			runToolFn(
				readProjectFx().pipe(
					Effect.map((project) => readProjectConfigResultFn(project, section)),
				),
			),
	);
	server.registerTool(
		"edit_project",
		{
			annotations: StudioToolAnnotations.replace,
			description: `Replace supplied non-item sections; omitted sections stay unchanged, null clears Music/SFX. Read the section with project_json and preserve unchanged values within it. Required token; immutable meta.id. Input schema: ${JSON.stringify(editProjectInputSchemaId)}.`,
			inputSchema: yield* createCatalogInputSchemaFx(JsonToolInputSchema),
		},
		async ({ input }) =>
			runToolFn(
				parseToolInputJsonFx(input, EditProjectInputSchema).pipe(
					Effect.flatMap((decodedInput) =>
						writeProjectFx(decodedInput.token, (project, repository) =>
							editProjectFx({
								input: decodedInput,
								notifyProjectChangedFn,
								project,
								repository,
							}),
						),
					),
				),
			),
	);
	server.registerTool(
		"material_read",
		{
			annotations: StudioToolAnnotations.readOnly,
			description:
				"Read one authored Material by exact UID. The {token,material} result can be edited and passed to edit_material. Generated bake data is omitted.",
			inputSchema: yield* createCatalogInputSchemaFx(MaterialReadInputSchema),
		},
		async ({ materialUid }) =>
			runToolFn(
				Effect.gen(function* () {
					const project = yield* readProjectFx();
					const { baked: _baked, ...material } = yield* readMaterialFx(
						project,
						materialUid,
					);
					const result = {
						token: project.token,
						material,
					};
					return {
						content: [
							{
								type: "text",
								text: JSON.stringify(result),
							},
						],
						structuredContent: result,
					};
				}),
			),
	);
	server.registerTool(
		"edit_material",
		{
			annotations: StudioToolAnnotations.guardedReplace,
			description: `Replace one existing Material using {token,material} from material_read. Omitted optional channels are disabled. Input schema: ${JSON.stringify(editMaterialInputSchemaId)}.`,
			inputSchema: yield* createCatalogInputSchemaFx(JsonToolInputSchema),
		},
		async ({ input }) =>
			runToolFn(
				parseToolInputJsonFx(input, EditMaterialInputSchema).pipe(
					Effect.flatMap(({ token, material }) =>
						writeProjectFx(token, (project, repository) =>
							Effect.gen(function* () {
								const previous = yield* readMaterialFx(project, material.uid);
								yield* commitProjectConfigFx({
									config: {
										...serializeGameConfigFn(project.config),
										materials: project.config.materials.map((entry) =>
											entry === previous ? material : entry,
										),
									},
									notifyProjectChangedFn,
									project,
									repository,
								});
								return {
									content: [
										{
											type: "text",
											text: `Edited Material ${readSingleLineValueFn(material.uid)}.`,
										},
									],
									structuredContent: {
										materialUid: material.uid,
									},
								};
							}),
						),
					),
				),
			),
	);
	server.registerTool(
		"edit_project_layout",
		{
			annotations: StudioToolAnnotations.guardedReplace,
			description:
				"Change new-Space default dimensions with the token from project_json; existing Spaces retain their dimensions.",
			inputSchema: yield* createCatalogInputSchemaFx(EditProjectLayoutInputSchema),
		},
		async ({ defaultSpaceSize, token }) =>
			runToolFn(
				writeProjectFx(token, (project, repository) =>
					editProjectLayoutFx({
						defaultSpaceSize,
						notifyProjectChangedFn,
						project,
						repository,
					}),
				),
			),
	);
	server.registerTool(
		"set_start_space",
		{
			annotations: StudioToolAnnotations.guardedReplace,
			description:
				"Assign an existing Space to an initial Space with the token from space_collection or project_json.",
			inputSchema: yield* createCatalogInputSchemaFx(SetStartSpaceInputSchema),
		},
		async ({ spaceUid, token }) =>
			runToolFn(
				writeProjectFx(token, (project, repository) =>
					updateStartSpaceFx({
						change: {
							type: "set",
						},
						spaceUid,
						notifyProjectChangedFn,
						project,
						repository,
					}),
				),
			),
	);
	server.registerTool(
		"remove_start_space",
		{
			annotations: StudioToolAnnotations.guardedReplace,
			description:
				"Remove a named Space from eager startup initialization. It initializes on its first valid use; the starting Space cannot be removed.",
			inputSchema: yield* createCatalogInputSchemaFx(RemoveStartSpaceInputSchema),
		},
		async ({ spaceUid, token }) =>
			runToolFn(
				writeProjectFx(token, (project, repository) =>
					updateStartSpaceFx({
						change: {
							type: "remove",
						},
						spaceUid,
						notifyProjectChangedFn,
						project,
						repository,
					}),
				),
			),
	);
	server.registerTool(
		"validate_project",
		{
			annotations: StudioToolAnnotations.readOnly,
			description:
				"Validate accepted gameplay semantics and resource references. Returns project/revision, error and warning counts, and all error details. Text is the default; Both formats show exact path segment arrays; format:json returns the canonical diagnostics. Set includeWarnings:true to list all non-blocking advisories; output can be large. Does not re-decode AVIF bytes.",
			inputSchema: yield* createCatalogInputSchemaFx(ValidateProjectInputSchema),
		},
		async (input) =>
			runToolFn(
				readProjectFx().pipe(
					Effect.flatMap((project) => readProjectValidationFx(project, input)),
				),
			),
	);
	server.registerTool(
		"rename_item",
		{
			annotations: StudioToolAnnotations.replace,
			description:
				"Rename an Item title, preserving UID. Requires the token from the preceding read.",
			inputSchema: yield* createCatalogInputSchemaFx(RenameItemInputSchema),
		},
		async ({ itemUid, title, token }) =>
			runToolFn(
				writeProjectFx(token, (project, repository) =>
					renameItemFx({
						itemUid,
						title,
						notifyProjectChangedFn,
						project,
						repository,
					}),
				),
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
