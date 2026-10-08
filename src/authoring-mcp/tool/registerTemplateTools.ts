import { createCatalogInputSchemaFn } from "./createCatalogInputSchemaFn";
import { EditorToolAnnotations } from "./EditorToolAnnotations";
import type { CallToolResult, McpServer } from "@modelcontextprotocol/server";
import { Effect } from "effect";
import { z } from "zod";
import type { TemplateSchema } from "~/board-template/schema/TemplateSchema";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { NonNegativeIntegerSchema } from "~/game-value/schema/NonNegativeIntegerSchema";
import { createFuzzySearchFn } from "~/fuzzy-search/fn/createFuzzySearchFn";
import type { Project } from "~/project-authoring/type/Project";
import type {
	ProjectRepository,
	ProjectRepositoryService,
} from "~/project-authoring/service/ProjectRepository";
import { readTemplateDeleteBlockersFn } from "~/template-authoring/fn/readTemplateDeleteBlockersFn";
import { CreateTemplateInputSchema } from "./CreateTemplateInputSchema";
import { EditTemplateInputSchema } from "./EditTemplateInputSchema";
import { EditTemplateCellsInputSchema } from "./EditTemplateCellsInputSchema";
import { JsonToolInputSchema } from "./JsonToolInputSchema";
import { parseToolInputJsonFx } from "./parseToolInputJsonFx";
import { mutateTemplateFx } from "./mutateTemplateFx";
import { resolveSchemaId } from "./resolveSchemaId";

const TemplateCollectionInputSchema = z
	.object({
		page: z.number().int().min(1).default(1),
		limit: z.number().int().min(1).max(100).default(25),
		query: z
			.string()
			.optional()
			.describe("Optional fuzzy search across template UID and title."),
	})
	.strict()
	.meta({
		$id: "urn:serakki:schema:mcp:template-collection-input",
		title: "Template collection input",
		description: "Pagination and UID/title search for board templates.",
	});
const TemplateReadInputSchema = z
	.object({
		templateUid: IdSchema,
	})
	.strict()
	.meta({
		$id: "urn:serakki:schema:mcp:template-read-input",
		title: "Template read input",
		description: "The immutable template UID returned by template_collection.",
	});
const DeleteTemplateInputSchema = z
	.object({
		templateUid: IdSchema,
		revision: NonNegativeIntegerSchema,
	})
	.strict()
	.meta({
		$id: "urn:serakki:schema:mcp:delete-template-input",
		title: "Delete template input",
		description: "The immutable UID and current project revision for guarded deletion.",
	});

const readTemplateFx = Effect.fn("readMcpTemplateFx")(function* (
	project: Project,
	templateUid: string,
) {
	const template = project.config.templates?.find((entry) => entry.uid === templateUid);
	if (template === undefined)
		return yield* Effect.fail(
			new Error(
				`Template ${templateUid} does not exist. Read template_collection for available UIDs.`,
			),
		);
	return template;
});

const readCollectionTextFn = (
	project: Project,
	input: z.infer<typeof TemplateCollectionInputSchema>,
) => {
	const templates = project.config.templates ?? [];
	const matches = createFuzzySearchFn({
		candidates: templates.map((template) => ({
			terms: [
				template.uid,
				template.title,
			],
			value: template,
		})),
	})(input.query ?? "");
	const entries = matches.slice((input.page - 1) * input.limit, input.page * input.limit);
	return [
		`Project: ${project.config.meta.title} [${project.projectId}]`,
		`Revision: ${project.revision}`,
		`Templates: ${templates.length}; matched: ${matches.length}; page: ${input.page}; returned: ${entries.length}`,
		...entries.map(
			(template) =>
				`- ${template.title} [${template.uid}] | ${template.width} × ${template.height} | items: ${template.board.length}`,
		),
		...(input.page * input.limit < matches.length
			? [
					`Next page: ${input.page + 1}`,
				]
			: []),
	].join("\n");
};

const readPlacementSymbolFn = (index: number): string => {
	let symbol = "";
	for (let value = index + 1; value > 0; value = Math.floor((value - 1) / 26))
		symbol = String.fromCharCode(65 + ((value - 1) % 26)) + symbol;
	return symbol;
};

const readBoardTextFn = (template: TemplateSchema.Type, project: Project): string[] => {
	const total = template.width * template.height;
	// Templates and runtime placements occupy one cell per item; artwork scale is visual only.
	const placements = template.board.map((cell, index) => ({
		...cell,
		symbol: readPlacementSymbolFn(index),
	}));
	const text = [
		`Occupied: ${placements.length} / ${total}`,
		`Free: ${total - placements.length}`,
	];
	// Dimensions are unbounded in canonical data. Never allocate an unbounded text grid or crop it silently.
	const maxMapCells = 10000;
	if (total > maxMapCells) {
		text.push(
			`Board map omitted: ${total} cells exceeds the ${maxMapCells}-cell rendering limit. No partial map is shown; all placements are listed below. Read template_json for canonical coordinates.`,
		);
	} else {
		const cells = new Map(
			placements.map((cell) => [
				`${cell.x},${cell.y}`,
				cell.symbol,
			]),
		);
		const columnWidth = Math.max(
			String(template.width - 1).length,
			readPlacementSymbolFn(Math.max(0, placements.length - 1)).length,
		);
		const rowWidth = String(template.height - 1).length;
		text.push(
			"Coordinates: zero-based; X increases left to right; Y increases top to bottom.",
			"```text",
			`${"x".padStart(rowWidth)}  ${Array.from(
				{
					length: template.width,
				},
				(_, x) => String(x).padStart(columnWidth),
			).join(" ")}`,
			"y",
		);
		for (let y = 0; y < template.height; y++) {
			const row = Array.from(
				{
					length: template.width,
				},
				(_, x) => (cells.get(`${x},${y}`) ?? ".").padStart(columnWidth),
			);
			text.push(`${String(y).padStart(rowWidth)}  ${row.join(" ")}`);
		}
		text.push("```");
	}
	text.push("Legend: . = empty");
	for (const cell of placements) {
		const item = project.config.itemById.get(cell.itemUid);
		text.push(
			`- ${cell.symbol} = ${item?.title ?? "Missing item"} [item:${cell.itemUid}] @ (${cell.x},${cell.y})`,
		);
	}
	return text;
};

const readDetailTextFx = Effect.fn("readTemplateDetailTextFx")(function* (
	project: Project,
	templateUid: string,
) {
	const template = yield* readTemplateFx(project, templateUid);
	const blockers = readTemplateDeleteBlockersFn(project.config, templateUid);
	return [
		`Template: ${template.title} [${template.uid}]`,
		`Project: ${project.config.meta.title} [${project.projectId}]`,
		`Revision: ${project.revision}`,
		`Board: ${template.width} × ${template.height}; items: ${template.board.length}`,
		...readBoardTextFn(template, project),
		`Deletion blockers: ${blockers.length}`,
		...blockers.map((entry) => `- ${entry.path.join(".")}: ${entry.message}`),
	].join("\n");
});

/** One discoverable template surface; reads share a snapshot and writes use the Editor repository. */
export const registerTemplateToolsFn = ({
	server,
	readProjectFx,
	repository,
	notifyProjectChangedFn,
	runToolFn,
}: {
	readonly server: McpServer;
	readonly readProjectFx: () => Effect.Effect<Project, unknown, ProjectRepository>;
	readonly repository: ProjectRepositoryService;
	readonly notifyProjectChangedFn: (projectId: string) => void;
	readonly runToolFn: (
		effect: Effect.Effect<string, unknown, ProjectRepository>,
	) => Promise<CallToolResult>;
}) => {
	const runMutationFx = (change: mutateTemplateFx.Change) =>
		readProjectFx().pipe(
			Effect.flatMap((project) =>
				mutateTemplateFx({
					change,
					project,
					repository,
					notifyProjectChangedFn,
				}),
			),
		);
	server.registerTool(
		"template_collection",
		{
			annotations: EditorToolAnnotations.readOnly,
			description:
				"Find Template UIDs, titles, dimensions, placement counts and revision. Cells/blockers: template_detail; complete JSON: template_json.",
			inputSchema: createCatalogInputSchemaFn(TemplateCollectionInputSchema),
		},
		async (input) =>
			runToolFn(
				readProjectFx().pipe(Effect.map((project) => readCollectionTextFn(project, input))),
			),
	);
	server.registerTool(
		"template_detail",
		{
			annotations: EditorToolAnnotations.readOnly,
			description:
				"Read a Template map, occupied/free cells, placement identities, deletion blockers and revision as text. Large maps are explicitly omitted; placements remain listed. Workflow: knowledge authoring.",
			inputSchema: createCatalogInputSchemaFn(TemplateReadInputSchema),
		},
		async ({ templateUid }) =>
			runToolFn(
				readProjectFx().pipe(
					Effect.flatMap((project) => readDetailTextFx(project, templateUid)),
				),
			),
	);
	server.registerTool(
		"template_json",
		{
			annotations: EditorToolAnnotations.readOnly,
			description:
				"Read complete JSON {revision, template} before whole-board replacement. Preserve unchanged cells; prefer edit_template_cells for local changes.",
			inputSchema: createCatalogInputSchemaFn(TemplateReadInputSchema),
		},
		async ({ templateUid }) =>
			runToolFn(
				readProjectFx().pipe(
					Effect.flatMap((project) =>
						readTemplateFx(project, templateUid).pipe(
							Effect.map((template) =>
								JSON.stringify(
									{
										revision: project.revision,
										template,
									},
									null,
									2,
								),
							),
						),
					),
				),
			),
	);
	server.registerTool(
		"create_template",
		{
			annotations: EditorToolAnnotations.guardedCreate,
			description: `Create a Template with generated UID at current revision. Omitted dimensions use fallback; omitted board is empty. Serialized input schema: ${JSON.stringify(resolveSchemaId(CreateTemplateInputSchema))} via schema. Workflow: knowledge authoring.`,
			inputSchema: createCatalogInputSchemaFn(JsonToolInputSchema),
		},
		async ({ input }) =>
			runToolFn(
				parseToolInputJsonFx(input, CreateTemplateInputSchema).pipe(
					Effect.flatMap((decoded) =>
						runMutationFx({
							type: "create",
							input: decoded,
						}),
					),
				),
			),
	);
	server.registerTool(
		"edit_template",
		{
			annotations: EditorToolAnnotations.guardedReplace,
			description: `Patch a Template at revision from template_json; board replaces all cells, omitted fields stay unchanged. Shrinking rejects stranded cells. Serialized input schema: ${JSON.stringify(resolveSchemaId(EditTemplateInputSchema))} via schema; workflow: knowledge authoring.`,
			inputSchema: createCatalogInputSchemaFn(JsonToolInputSchema),
		},
		async ({ input }) =>
			runToolFn(
				parseToolInputJsonFx(input, EditTemplateInputSchema).pipe(
					Effect.flatMap((decoded) =>
						runMutationFx({
							type: "edit",
							input: decoded,
						}),
					),
				),
			),
	);
	server.registerTool(
		"edit_template_cells",
		{
			annotations: EditorToolAnnotations.guardedReplace,
			description: `Apply ordered zero-based cell changes at current revision; all validate before one best-effort commit. Serialized input schema: ${JSON.stringify(resolveSchemaId(EditTemplateCellsInputSchema))} via schema. Cell occupancy rules and workflow: knowledge authoring.`,
			inputSchema: createCatalogInputSchemaFn(JsonToolInputSchema),
		},
		async ({ input }) =>
			runToolFn(
				parseToolInputJsonFx(input, EditTemplateCellsInputSchema).pipe(
					Effect.flatMap((decoded) =>
						runMutationFx({
							type: "cells",
							input: decoded,
						}),
					),
				),
			),
	);
	server.registerTool(
		"delete_template",
		{
			annotations: EditorToolAnnotations.guardedReplace,
			description:
				"Delete an unreferenced Template at revision from template_detail. Start assignments, Template outcomes and Inventory destinations block deletion; no cascade or reassignment.",
			inputSchema: createCatalogInputSchemaFn(DeleteTemplateInputSchema),
		},
		async (input) =>
			runToolFn(
				runMutationFx({
					type: "delete",
					input,
				}),
			),
	);
};
