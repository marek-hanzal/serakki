import type { ProjectPayloadSchema } from "~/project-authoring/schema/ProjectPayloadSchema";
import { createCatalogInputSchemaFx } from "~/authoring-mcp/fx/createCatalogInputSchemaFx";
import { AudioCollectionInputSchema } from "~/authoring-mcp/schema/AudioCollectionInputSchema";
import { readAudioCollectionTextFn } from "~/authoring-mcp/fn/readAudioCollectionTextFn";
import { StudioToolAnnotations } from "~/authoring-mcp/constant/StudioToolAnnotations";
import { formatVersionFn } from "~/game-version/fn/formatVersionFn";
import type { CallToolResult, McpServer } from "@modelcontextprotocol/server";
import { Effect } from "effect";
import { z } from "zod";

import type { ProjectRepository } from "~/project-authoring/service/ProjectRepository";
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
import { readProjectValidationTextFx } from "~/authoring-mcp/fx/readProjectValidationTextFx";
import { renameItemFx } from "~/authoring-mcp/fx/renameItemFx";
import { resolveSchemaIdFx } from "~/authoring-mcp/fx/resolveSchemaIdFx";
import { updateStartSpaceFx } from "~/authoring-mcp/fx/updateStartSpaceFx";
import { readItemDiagnosticsFn } from "~/game-config-diagnostic/fn/readItemDiagnosticsFn";
import { formatItemDiagnosticsTextFn } from "~/game-config-diagnostic/fn/formatItemDiagnosticsTextFn";

const McpProjectRevisionSchema = z.number().int().nonnegative().meta({
	id: "McpProjectRevisionSchema",
	description: "The exact project revision returned by the preceding read tool.",
});

const ProjectConfigInputSchema = z.object({}).strict().meta({
	$id: "urn:serakki:schema:mcp:project-json-input",
	title: "Project configuration tool input",
	description: "The project configuration read tool accepts no arguments.",
});

const ValidateProjectInputSchema = z
	.object({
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
		revision: McpProjectRevisionSchema.optional(),
	})
	.strict()
	.meta({
		$id: "urn:serakki:schema:mcp:rename-item-input",
		title: "Rename item tool input",
		description: "An item title change with immutable UID and revision guard.",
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
			"Read-only, non-blocking authoring advisories from one accepted configuration snapshot. Text only, with one-based pagination.",
	});

const readItemDiagnosticsTextFx = Effect.fn("readItemDiagnosticsTextFx")(function* (
	project: ProjectPayloadSchema.Type,
	input: z.output<typeof ItemDiagnosticsInputSchema>,
) {
	if (input.revision !== undefined && input.revision !== project.revision)
		return yield* Effect.fail(
			new Error(
				`Diagnostics revision changed: expected ${input.revision}, current ${project.revision}. Reread page 1.`,
			),
		);
	const report = readItemDiagnosticsFn({
		config: project.config,
		projectId: project.projectId,
		revision: project.revision,
		itemUid: input.itemUid,
	});
	if (report === undefined)
		return yield* Effect.fail(new Error(`Item ${input.itemUid} does not exist.`));
	if (input.snapshotId !== undefined && input.snapshotId !== report.snapshotId)
		return yield* Effect.fail(
			new Error("Diagnostics configuration snapshot changed. Reread page 1."),
		);
	const text = formatItemDiagnosticsTextFn(report, input);
	if (new TextEncoder().encode(text).byteLength > 32 * 1024)
		return yield* Effect.fail(
			new Error(
				"Diagnostics page exceeds 32 KiB. Retry with a smaller limit, or export the full text from Studio Diagnostics if one finding is too large.",
			),
		);
	return text;
});

const DeleteItemInputSchema = z
	.object({
		itemUid: IdSchema.describe("The exact item UID inspected by item_delete_impact."),
		revision: McpProjectRevisionSchema,
		force: z
			.boolean()
			.default(false)
			.describe("False performs a safe delete; true applies the previewed cleanup."),
	})
	.strict()
	.meta({
		$id: "urn:serakki:schema:mcp:delete-item-input",
		title: "Delete item tool input",
		description: "A revision-guarded safe or forced item deletion request.",
	});

const EditProjectLayoutInputSchema = z
	.object({
		revision: McpProjectRevisionSchema,
		defaultSpaceSize: SizeSchema.describe("Default dimensions for newly created Spaces."),
	})
	.strict()
	.meta({
		$id: "urn:serakki:schema:mcp:edit-project-layout-input",
		minProperties: 2,
		title: "Edit project layout tool input",
		description: "A revision-pinned patch of the new-Space dimension preset.",
	});

const SetStartSpaceInputSchema = z
	.object({
		revision: McpProjectRevisionSchema,
		spaceUid: IdSchema,
	})
	.strict()
	.meta({
		$id: "urn:serakki:schema:mcp:set-start-space-input",
		title: "Initialize Space at startup",
		description:
			"Initialize the named global Space at game startup at an exact project revision.",
	});
const RemoveStartSpaceInputSchema = z
	.object({
		revision: McpProjectRevisionSchema,
		spaceUid: IdSchema,
	})
	.strict()
	.meta({
		$id: "urn:serakki:schema:mcp:remove-start-space-input",
		title: "Remove Space startup initialization",
		description: "Remove one initial space assignment at an exact project revision.",
	});

const readProjectConfigTextFn = (project: ProjectPayloadSchema.Type) => {
	const {
		itemById: _items,
		$schema: _schema,
		translations: _translations,
		...config
	} = project.config;
	return JSON.stringify({
		projectId: project.projectId,
		revision: project.revision,
		version: formatVersionFn(project.version),
		config,
	});
};

const formatListFn = (values: ReadonlyArray<string>) =>
	values.length === 0 ? "none" : values.join(", ");

const readItemDeleteImpactTextFx = Effect.fn("readItemDeleteImpactTextFx")(function* (
	project: ProjectPayloadSchema.Type,
	itemUid: string,
) {
	const { blockers, impact, item } = yield* readItemDeleteImpactFx(project, itemUid);
	const lines = [
		"Item delete impact",
		`UID: ${item.uid}`,
		`Revision: ${project.revision}`,
		`References: ${blockers.length}`,
		`Safe delete: ${blockers.length === 0 ? "yes" : "no"}`,
	];
	if (blockers.length > 0) {
		lines.push("Reference paths:");
		for (const blocker of blockers)
			lines.push(`- ${blocker.path.join(".")}: ${blocker.message}`);
	}
	if (impact === null) {
		lines.push("Force delete unavailable: remove the Condition references to this Item first.");
		return lines.join("\n");
	}
	lines.push(
		"Force cleanup:",
		`- Lines removed: ${formatListFn(impact.removedLines.map(({ ownerItemUid, lineUid }) => `${ownerItemUid}/${lineUid}`))}`,
		`- Interaction rules removed: ${formatListFn(impact.removedInteractionRules.map(({ ownerItemUid, ruleNumber }) => `${ownerItemUid}#${ruleNumber}`))}`,
		...impact.removedSpaceEntries.map(
			(space) =>
				`- Space ${space.title} (${space.spaceUid}): ${space.count} placements removed`,
		),
	);
	return lines.join("\n");
});

/** Registers the project lifecycle and destructive gameplay-design tools as one coherent surface. */
// Schema preparation must not split the previously synchronous registration segment.
export const registerGameplayDesignToolsFx = Effect.fn("registerGameplayDesignToolsFx")(function* ({
	notifyProjectChangedFn,
	readProjectFx,
	repository,
	runToolFn,
	server,
}: {
	readonly notifyProjectChangedFn: (projectId: string) => void;
	readonly readProjectFx: () => Effect.Effect<
		ProjectPayloadSchema.Type,
		unknown,
		ProjectRepository
	>;
	readonly repository: ProjectRepository.Service;
	readonly runToolFn: (
		effect: Effect.Effect<string | CallToolResult, unknown, ProjectRepository>,
	) => Promise<CallToolResult>;
	readonly server: McpServer;
}) {
	const editProjectInputSchemaId = yield* resolveSchemaIdFx(EditProjectInputSchema);
	server.registerTool(
		"item_diagnostics",
		{
			annotations: StudioToolAnnotations.readOnly,
			description:
				"Read actionable, non-blocking Item authoring advisories as text only, with exact sources, remedies and accepted revision. No Runtime or full Item dump. Paginated; optional revision guard. Coverage is limited and an empty report is not a gameplay safety proof.",
			inputSchema: yield* createCatalogInputSchemaFx(ItemDiagnosticsInputSchema),
		},
		async (input) =>
			runToolFn(
				readProjectFx().pipe(
					Effect.flatMap((project) => readItemDiagnosticsTextFx(project, input)),
				),
			),
	);
	server.registerTool(
		"audio_collection",
		{
			annotations: StudioToolAnnotations.readOnly,
			description:
				"Find audio resource UIDs and titles with fuzzy search and pagination. Required type: music or sfx.",
			inputSchema: yield* createCatalogInputSchemaFx(AudioCollectionInputSchema),
		},
		async (input) =>
			runToolFn(
				readProjectFx().pipe(
					Effect.map((project) => readAudioCollectionTextFn(project, input)),
				),
			),
	);
	server.registerTool(
		"project_json",
		{
			annotations: StudioToolAnnotations.readOnly,
			description:
				"Read non-item project config and revision as JSON, excluding translation dictionaries. Use export_translations for translated content, item_read (format json) or space_read (format json) for focused documents.",
			inputSchema: yield* createCatalogInputSchemaFx(ProjectConfigInputSchema),
		},
		async () => runToolFn(readProjectFx().pipe(Effect.map(readProjectConfigTextFn))),
	);
	server.registerTool(
		"edit_project",
		{
			annotations: StudioToolAnnotations.replace,
			description: `Replace supplied non-item sections; omitted sections stay unchanged, null clears Music/SFX. Read project_json and preserve unchanged values within replaced sections. Required revision; immutable meta.id. Input schema: ${JSON.stringify(editProjectInputSchemaId)}.`,
			inputSchema: yield* createCatalogInputSchemaFx(JsonToolInputSchema),
		},
		async ({ input }) =>
			runToolFn(
				parseToolInputJsonFx(input, EditProjectInputSchema).pipe(
					Effect.flatMap((decodedInput) =>
						readProjectFx().pipe(
							Effect.flatMap((project) =>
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
			),
	);
	server.registerTool(
		"edit_project_layout",
		{
			annotations: StudioToolAnnotations.guardedReplace,
			description:
				"Change new-Space default dimensions at revision from project_json; existing Spaces retain their dimensions.",
			inputSchema: yield* createCatalogInputSchemaFx(EditProjectLayoutInputSchema),
		},
		async ({ defaultSpaceSize, revision }) =>
			runToolFn(
				readProjectFx().pipe(
					Effect.flatMap((project) =>
						editProjectLayoutFx({
							defaultSpaceSize,
							notifyProjectChangedFn,
							project,
							repository,
							revision,
						}),
					),
				),
			),
	);
	server.registerTool(
		"set_start_space",
		{
			annotations: StudioToolAnnotations.guardedReplace,
			description:
				"Assign an existing Space to an initial Space at revision from space_collection or project_json.",
			inputSchema: yield* createCatalogInputSchemaFx(SetStartSpaceInputSchema),
		},
		async ({ spaceUid, revision }) =>
			runToolFn(
				readProjectFx().pipe(
					Effect.flatMap((project) =>
						updateStartSpaceFx({
							change: {
								type: "set",
							},
							spaceUid,
							notifyProjectChangedFn,
							project,
							repository,
							revision,
						}),
					),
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
		async ({ spaceUid, revision }) =>
			runToolFn(
				readProjectFx().pipe(
					Effect.flatMap((project) =>
						updateStartSpaceFx({
							change: {
								type: "remove",
							},
							spaceUid,
							notifyProjectChangedFn,
							project,
							repository,
							revision,
						}),
					),
				),
			),
	);
	server.registerTool(
		"validate_project",
		{
			annotations: StudioToolAnnotations.readOnly,
			description:
				"Validate accepted gameplay semantics and resource references. Defaults to includeWarnings:false: returns project/revision, error and warning counts, and all error details. Warnings are non-blocking advisories, not failed validation or a request to fix unrelated content. Set includeWarnings:true for a targeted warning review; lists every warning and can be large. Does not re-decode AVIF bytes.",
			inputSchema: yield* createCatalogInputSchemaFx(ValidateProjectInputSchema),
		},
		async ({ includeWarnings }) =>
			runToolFn(
				readProjectFx().pipe(
					Effect.flatMap((project) =>
						readProjectValidationTextFx(project, includeWarnings),
					),
				),
			),
	);
	server.registerTool(
		"rename_item",
		{
			annotations: StudioToolAnnotations.replace,
			description:
				"Rename an Item title, preserving UID. Optional revision rejects a stale preceding read.",
			inputSchema: yield* createCatalogInputSchemaFx(RenameItemInputSchema),
		},
		async ({ itemUid, title, revision }) =>
			runToolFn(
				readProjectFx().pipe(
					Effect.flatMap((project) =>
						renameItemFx({
							itemUid,
							title,
							notifyProjectChangedFn,
							project,
							repository,
							revision,
						}),
					),
				),
			),
	);
	server.registerTool(
		"item_delete_impact",
		{
			annotations: StudioToolAnnotations.readOnly,
			description:
				"Preview safe-deletion blockers and force cleanup. Read immediately before delete_item and copy its revision.",
			inputSchema: yield* createCatalogInputSchemaFx(ItemDeleteImpactInputSchema),
		},
		async ({ itemUid }) =>
			runToolFn(
				readProjectFx().pipe(
					Effect.flatMap((project) => readItemDeleteImpactTextFx(project, itemUid)),
				),
			),
	);
	server.registerTool(
		"delete_item",
		{
			annotations: StudioToolAnnotations.guardedReplace,
			description:
				"Delete at revision from item_delete_impact. Safe mode rejects references; force removes the previewed referencing structures in one best-effort project write.",
			inputSchema: yield* createCatalogInputSchemaFx(DeleteItemInputSchema),
		},
		async ({ force, itemUid, revision }) =>
			runToolFn(
				readProjectFx().pipe(
					Effect.flatMap((project) =>
						deleteItemFx({
							force,
							itemUid,
							notifyProjectChangedFn,
							project,
							repository,
							revision,
						}),
					),
				),
			),
	);
}, Effect.uninterruptible);
