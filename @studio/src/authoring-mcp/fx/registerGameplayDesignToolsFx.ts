import { readProjectOwnedUidsFn } from "~studio/game-config-source/fn/readProjectOwnedUidsFn";
import { EngineImage } from "~/engine-worker/service/EngineImage";
import { allocateProjectUidFx } from "~studio/project-authoring/fx/allocateProjectUidFx";
import { OpaqueIdSchema } from "~/game-value/schema/OpaqueIdSchema";
import { CreateMaterialsInputSchema } from "~studio/authoring-mcp/schema/CreateMaterialsInputSchema";
import { readAuthoringTextResultFn } from "~studio/authoring-mcp/fn/readAuthoringTextResultFn";
import { readSingleLineValueFn } from "~/game-config-diagnostic/fn/readSingleLineValueFn";
import { formatDiagnosticPathFn } from "~studio/game-config-diagnostic/fn/formatDiagnosticPathFn";
import type { ProjectPayloadSchema } from "~studio/project-authoring/schema/ProjectPayloadSchema";
import { createCatalogInputSchemaFx } from "~studio/authoring-mcp/fx/createCatalogInputSchemaFx";
import { AudioCollectionInputSchema } from "~studio/authoring-mcp/schema/AudioCollectionInputSchema";
import { readAudioCollectionResultFn } from "~studio/authoring-mcp/fn/readAudioCollectionResultFn";
import { StudioToolAnnotations } from "~studio/authoring-mcp/constant/StudioToolAnnotations";
import { formatVersionFn } from "~studio/game-version/fn/formatVersionFn";
import type { StudioMcpConfigTools } from "~studio/authoring-mcp/type/StudioMcpConfigTools";
import { Effect } from "effect";
import { z } from "zod";

import { TitleSchema } from "~/game-value/schema/TitleSchema";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { SizeSchema } from "~/item-location/schema/SizeSchema";
import { deleteItemFx } from "~studio/authoring-mcp/fx/deleteItemFx";
import { EditProjectInputSchema } from "~studio/authoring-mcp/schema/EditProjectInputSchema";
import { JsonToolInputSchema } from "~studio/authoring-mcp/schema/JsonToolInputSchema";
import { editProjectLayoutFx } from "~studio/authoring-mcp/fx/editProjectLayoutFx";
import { editProjectFx } from "~studio/authoring-mcp/fx/editProjectFx";
import { parseToolInputJsonFx } from "~studio/authoring-mcp/fx/parseToolInputJsonFx";
import { readItemDeleteImpactFx } from "~studio/authoring-mcp/fx/readItemDeleteImpactFx";
import { readProjectValidationFx } from "~studio/authoring-mcp/fx/readProjectValidationFx";
import type { createMcpEvidenceFx } from "~studio/authoring-mcp/fx/createMcpEvidenceFx";
import { renameItemFx } from "~studio/authoring-mcp/fx/renameItemFx";
import { resolveSchemaIdFx } from "~studio/authoring-mcp/fx/resolveSchemaIdFx";
import { updateStartSpaceFx } from "~studio/authoring-mcp/fx/updateStartSpaceFx";
import { commitProjectConfigFx } from "~studio/authoring-mcp/fx/commitProjectConfigFx";
import { EditMaterialInputSchema } from "~studio/authoring-mcp/schema/EditMaterialInputSchema";
import { serializeGameConfigFn } from "~/game-config/fn/serializeGameConfigFn";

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
	materialUid: number,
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
		publishReport: z
			.boolean()
			.default(false)
			.describe("Retain this result as a shareable MCP resource."),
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
		token: OpaqueIdSchema,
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

const EditProjectLayoutInputSchema = z
	.object({
		token: OpaqueIdSchema,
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
		token: OpaqueIdSchema,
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
		token: OpaqueIdSchema,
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

/** Registers the project lifecycle and destructive gameplay-design tools as one coherent surface. */
// Schema preparation must not split the previously synchronous registration segment.
export const registerGameplayDesignToolsFx = Effect.fn("registerGameplayDesignToolsFx")(function* ({
	notifyProjectChangedFn,
	publishValidationReportFx,
	readValidationReportEpochFn,
	readProjectFx,
	writeProjectFx,
	runToolFn,
	server,
}: StudioMcpConfigTools & {
	readonly publishValidationReportFx: createMcpEvidenceFx.Output["publishFx"];
	readonly readValidationReportEpochFn: () => number;
}) {
	const image = yield* EngineImage;
	const editProjectInputSchemaId = yield* resolveSchemaIdFx(EditProjectInputSchema);
	const createMaterialsInputSchemaId = yield* resolveSchemaIdFx(CreateMaterialsInputSchema);
	const editMaterialInputSchemaId = yield* resolveSchemaIdFx(EditMaterialInputSchema);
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
		"create_materials",
		{
			annotations: StudioToolAnnotations.guardedCreate,
			description: `Create 1–20 Materials atomically from imported Artwork UIDs. Omit uid/baked; Studio generates them. Preserves existing Materials and Items. Receipt materialUids follows request order; copy its token for assignment or edit_material. Input schema: ${JSON.stringify(createMaterialsInputSchemaId)}.`,
			inputSchema: yield* createCatalogInputSchemaFx(JsonToolInputSchema),
		},
		async ({ input }) =>
			runToolFn(
				parseToolInputJsonFx(input, CreateMaterialsInputSchema).pipe(
					Effect.flatMap(({ token, materials }) =>
						writeProjectFx(token, (project, repository) =>
							Effect.gen(function* () {
								const occupied = new Set(
									readProjectOwnedUidsFn(
										project.config,
										project.resources.map(({ uid }) => uid),
									),
								);
								const created = yield* Effect.forEach(materials, (material) =>
									Effect.gen(function* () {
										const uid = yield* allocateProjectUidFx(occupied);
										occupied.add(uid);
										return {
											...material,
											uid,
										};
									}),
								);
								yield* commitProjectConfigFx({
									config: {
										...serializeGameConfigFn(project.config),
										materials: [
											...project.config.materials,
											...created,
										],
									},
									project,
									repository,
									notifyProjectChangedFn,
								});
								return {
									content: [
										{
											type: "text" as const,
											text: `Created ${created.length} Materials. UIDs in structuredContent.materialUids follow request order.`,
										},
									],
									structuredContent: {
										materialUids: created.map(({ uid }) => uid),
									},
								};
							}),
						),
					),
				),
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
				"Validate accepted gameplay semantics and resource references. Returns project/revision, error and warning counts, and exact paths for all errors. format:json returns canonical diagnostics. Set includeWarnings:true for advisory details. Set publishReport:true for a shareable MCP resource pinned to this result.",
			inputSchema: yield* createCatalogInputSchemaFx(ValidateProjectInputSchema),
		},
		async (input) =>
			runToolFn(
				Effect.gen(function* () {
					const epoch = readValidationReportEpochFn();
					const project = yield* readProjectFx();
					const { text, reportJson } = yield* readProjectValidationFx(
						project,
						input,
					).pipe(Effect.provideService(EngineImage, image));
					if (reportJson === undefined) return text;
					const publication = yield* publishValidationReportFx({
						epoch,
						projectId: project.projectId,
						segment: `r-${project.revision}`,
						name: `Validation report for revision ${project.revision}`,
						text: reportJson,
					});
					return {
						content: [
							{
								type: "text" as const,
								text,
							},
						],
						structuredContent:
							"uri" in publication
								? {
										reportUri: publication.uri,
									}
								: {
										reportUnavailable: publication.unavailable,
									},
					};
				}),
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
