import type { ProjectPayloadSchema } from "~/project-authoring/schema/ProjectPayloadSchema";
import { createCatalogInputSchemaFx } from "~/authoring-mcp/fx/createCatalogInputSchemaFx";
import { AuthoredSpaceSchema } from "~/space/schema/AuthoredSpaceSchema";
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
			.default(true)
			.describe("Whether warning diagnostics should be included in the result."),
	})
	.strict()
	.meta({
		$id: "urn:serakki:schema:mcp:validate-project-input",
		title: "Validate project tool input",
		description: "Controls whether project validation includes warning diagnostics.",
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
		board: SizeSchema.describe("The complete replacement board size."),
	})
	.strict()
	.meta({
		$id: "urn:serakki:schema:mcp:edit-project-layout-input",
		minProperties: 2,
		title: "Edit project layout tool input",
		description: "A revision-pinned patch of the board size.",
	});

const SetStartSpaceInputSchema = z
	.object({
		revision: McpProjectRevisionSchema,
		space: AuthoredSpaceSchema,
		templateUid: IdSchema,
	})
	.strict()
	.meta({
		$id: "urn:serakki:schema:mcp:set-start-space-input",
		title: "Set initial space template",
		description:
			"Assign a reusable template to one initial space at an exact project revision.",
	});
const RemoveStartSpaceInputSchema = z
	.object({
		revision: McpProjectRevisionSchema,
		space: AuthoredSpaceSchema,
	})
	.strict()
	.meta({
		$id: "urn:serakki:schema:mcp:remove-start-space-input",
		title: "Remove initial space template",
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
	lines.push(
		"Force cleanup:",
		`- Lines removed: ${formatListFn(impact.removedLines.map(({ ownerItemUid, lineUid }) => `${ownerItemUid}/${lineUid}`))}`,
		`- Merge rules removed: ${formatListFn(impact.removedMergeRules.map(({ ownerItemUid, ruleNumber }) => `${ownerItemUid}#${ruleNumber}`))}`,
		`- Lifetime rules removed (timer retained): ${formatListFn(impact.removedLifetimeRules.map(({ ownerItemUid, ruleNumber }) => `lifetime rule items.${ownerItemUid}.lifetime.rules.${ruleNumber - 1} from ${project.config.itemById.get(ownerItemUid)?.title ?? ownerItemUid} (${ownerItemUid})`))}`,
		...impact.removedTemplateEntries.map(
			(template) =>
				`- Template ${template.title} (${template.templateUid}): ${template.count} placements removed`,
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
				"Read non-item project config and revision as JSON, excluding translation dictionaries. Use export_translations for translated content, item_read (format json) or template_read (format json) for focused documents.",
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
				"Change fallback/new-template dimensions at revision from project_json; existing Templates retain their dimensions.",
			inputSchema: yield* createCatalogInputSchemaFx(EditProjectLayoutInputSchema),
		},
		async ({ board, revision }) =>
			runToolFn(
				readProjectFx().pipe(
					Effect.flatMap((project) =>
						editProjectLayoutFx({
							board,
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
				"Assign an existing Template to an initial Space at revision from template_collection or project_json.",
			inputSchema: yield* createCatalogInputSchemaFx(SetStartSpaceInputSchema),
		},
		async ({ templateUid, space, revision }) =>
			runToolFn(
				readProjectFx().pipe(
					Effect.flatMap((project) =>
						updateStartSpaceFx({
							change: {
								templateUid,
								type: "set",
							},
							space,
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
				"Remove one initial Space assignment at revision from project_json. Template remains; the Space starts empty with fallback dimensions.",
			inputSchema: yield* createCatalogInputSchemaFx(RemoveStartSpaceInputSchema),
		},
		async ({ space, revision }) =>
			runToolFn(
				readProjectFx().pipe(
					Effect.flatMap((project) =>
						updateStartSpaceFx({
							change: {
								type: "remove",
							},
							space,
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
				"Validate saved gameplay semantics and resource references; returns text diagnostics. Does not re-decode AVIF bytes.",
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
