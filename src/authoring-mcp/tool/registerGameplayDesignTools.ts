import { createCatalogInputSchemaFn } from "./createCatalogInputSchemaFn";
import { AuthoredSpaceSchema } from "~/space/schema/AuthoredSpaceSchema";
import { AudioCollectionInputSchema } from "./AudioCollectionInputSchema";
import { readAudioCollectionTextFn } from "./fn/readAudioCollectionTextFn";
import { EditorToolAnnotations } from "./EditorToolAnnotations";
import { formatVersionFn } from "~/game-version/fn/formatVersionFn";
import type { CallToolResult, McpServer } from "@modelcontextprotocol/server";
import { Effect } from "effect";
import { z } from "zod";

import type { Project } from "~/project-authoring/type/Project";
import type {
	ProjectRepository,
	ProjectRepositoryService,
} from "~/project-authoring/service/ProjectRepository";
import { TitleSchema } from "~/game-value/schema/TitleSchema";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { EditorProjectSizeSchema } from "~/project-authoring/schema/ProjectFormSchema";
import { deleteItemFx } from "./deleteItemFx";
import { EditProjectInputSchema } from "./EditProjectInputSchema";
import { JsonToolInputSchema } from "./JsonToolInputSchema";
import { editProjectLayoutFx } from "./editProjectLayoutFx";
import { editProjectFx } from "./editProjectFx";
import { parseToolInputJsonFx } from "./parseToolInputJsonFx";
import { readItemDeleteImpactFx } from "./readItemDeleteImpactFx";
import { readProjectValidationTextFx } from "./readProjectValidationTextFx";
import { renameItemFx } from "./renameItemFx";
import { resolveSchemaId } from "./resolveSchemaId";
import { updateStartSpaceFx } from "./updateStartSpaceFx";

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
		board: EditorProjectSizeSchema.describe("The complete replacement board size."),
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

const readProjectConfigTextFn = (project: Project) => {
	const { itemById: _items, $schema: _schema, ...config } = project.config;
	return JSON.stringify(
		{
			projectId: project.projectId,
			revision: project.revision,
			version: formatVersionFn(project.version),
			config,
		},
		null,
		2,
	);
};

const formatListFn = (values: ReadonlyArray<string>) =>
	values.length === 0 ? "none" : values.join(", ");

const readItemDeleteImpactTextFx = Effect.fn("readItemDeleteImpactTextFx")(function* (
	project: Project,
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
export const registerGameplayDesignToolsFn = ({
	notifyProjectChangedFn,
	readProjectFx,
	repository,
	runToolFn,
	server,
}: {
	readonly notifyProjectChangedFn: (projectId: string) => void;
	readonly readProjectFx: () => Effect.Effect<Project, unknown, ProjectRepository>;
	readonly repository: ProjectRepositoryService;
	readonly runToolFn: (
		effect: Effect.Effect<string, unknown, ProjectRepository>,
	) => Promise<CallToolResult>;
	readonly server: McpServer;
}) => {
	const editProjectInputSchemaId = resolveSchemaId(EditProjectInputSchema);
	for (const type of [
		"music",
		"sfx",
	] as const)
		server.registerTool(
			`${type}_collection`,
			{
				annotations: EditorToolAnnotations.readOnly,
				description: `Find ${type} resource UIDs and titles with fuzzy search and pagination. Assignment: knowledge authoring.`,
				inputSchema: createCatalogInputSchemaFn(AudioCollectionInputSchema),
			},
			async (input) =>
				runToolFn(
					readProjectFx().pipe(
						Effect.map((project) => readAudioCollectionTextFn(project, type, input)),
					),
				),
		);
	server.registerTool(
		"project_json",
		{
			annotations: EditorToolAnnotations.readOnly,
			description:
				"Read complete non-item project config and revision as JSON; use item_json or template_json for focused documents.",
			inputSchema: createCatalogInputSchemaFn(ProjectConfigInputSchema),
		},
		async () => runToolFn(readProjectFx().pipe(Effect.map(readProjectConfigTextFn))),
	);
	server.registerTool(
		"edit_project",
		{
			annotations: EditorToolAnnotations.replace,
			description: `Replace supplied non-item sections; omitted sections stay unchanged, null clears Music/SFX. Read project_json and preserve unchanged values within replaced sections. Required revision; immutable meta.id. Serialized input schema: ${JSON.stringify(editProjectInputSchemaId)} via schema. Workflow: knowledge authoring.`,
			inputSchema: createCatalogInputSchemaFn(JsonToolInputSchema),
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
			annotations: EditorToolAnnotations.guardedReplace,
			description:
				"Change fallback/new-template dimensions at revision from project_json; existing Templates retain their dimensions.",
			inputSchema: createCatalogInputSchemaFn(EditProjectLayoutInputSchema),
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
			annotations: EditorToolAnnotations.guardedReplace,
			description:
				"Assign an existing Template to an initial Space at revision from template_collection or project_json. Workflow: knowledge authoring.",
			inputSchema: createCatalogInputSchemaFn(SetStartSpaceInputSchema),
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
			annotations: EditorToolAnnotations.guardedReplace,
			description:
				"Remove one initial Space assignment at revision from project_json. Template remains; the Space starts empty with fallback dimensions.",
			inputSchema: createCatalogInputSchemaFn(RemoveStartSpaceInputSchema),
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
			annotations: EditorToolAnnotations.readOnly,
			description:
				"Validate saved gameplay semantics and resource references; returns text diagnostics. Does not re-decode AVIF bytes.",
			inputSchema: createCatalogInputSchemaFn(ValidateProjectInputSchema),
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
			annotations: EditorToolAnnotations.replace,
			description:
				"Rename an Item title, preserving UID. Optional revision rejects a stale preceding read.",
			inputSchema: createCatalogInputSchemaFn(RenameItemInputSchema),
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
			annotations: EditorToolAnnotations.readOnly,
			description:
				"Preview safe-deletion blockers and force cleanup. Read immediately before delete_item and copy its revision.",
			inputSchema: createCatalogInputSchemaFn(ItemDeleteImpactInputSchema),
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
			annotations: EditorToolAnnotations.guardedReplace,
			description:
				"Delete at revision from item_delete_impact. Safe mode rejects references; force removes the previewed referencing structures in one best-effort project write. Cleanup: knowledge authoring.",
			inputSchema: createCatalogInputSchemaFn(DeleteItemInputSchema),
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
};
