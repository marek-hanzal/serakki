import type { ProjectPayloadSchema } from "~/project-authoring/schema/ProjectPayloadSchema";
import { createCatalogInputSchemaFx } from "~/authoring-mcp/fx/createCatalogInputSchemaFx";
import { StudioToolAnnotations } from "~/authoring-mcp/constant/StudioToolAnnotations";
import type { CallToolResult, McpServer } from "@modelcontextprotocol/server";
import { Effect } from "effect";
import { z } from "zod";
import type { TemplateSchema } from "~/board-template/schema/TemplateSchema";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { NonNegativeIntegerSchema } from "~/game-value/schema/NonNegativeIntegerSchema";
import { createFuzzySearchFn } from "~/fuzzy-search/fn/createFuzzySearchFn";

import type { ProjectRepository } from "~/project-authoring/service/ProjectRepository";
import { readTemplateDeleteBlockersFn } from "~/template-authoring/fn/readTemplateDeleteBlockersFn";
import { CreateTemplateInputSchema } from "~/authoring-mcp/schema/CreateTemplateInputSchema";
import { EditTemplateInputSchema } from "~/authoring-mcp/schema/EditTemplateInputSchema";
import { EditTemplateCellsInputSchema } from "~/authoring-mcp/schema/EditTemplateCellsInputSchema";
import { JsonToolInputSchema } from "~/authoring-mcp/schema/JsonToolInputSchema";
import { parseToolInputJsonFx } from "~/authoring-mcp/fx/parseToolInputJsonFx";
import { mutateTemplateFx } from "~/authoring-mcp/fx/mutateTemplateFx";
import { resolveSchemaIdFx } from "~/authoring-mcp/fx/resolveSchemaIdFx";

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
type TemplateCollectionInputSchema = typeof TemplateCollectionInputSchema;
namespace TemplateCollectionInputSchema {
	export type Type = z.output<TemplateCollectionInputSchema>;
}
const TemplateReadInputSchema = z
	.object({
		format: z.enum([
			"text",
			"json",
		]),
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
	project: ProjectPayloadSchema.Type,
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
	project: ProjectPayloadSchema.Type,
	input: TemplateCollectionInputSchema.Type,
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

const readBoardTextFn = (
	template: TemplateSchema.Type,
	project: ProjectPayloadSchema.Type,
): string[] => {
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
			`Board map omitted: ${total} cells exceeds the ${maxMapCells}-cell rendering limit. No partial map is shown; all placements are listed below. Read template_read (format json) for canonical coordinates.`,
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
	project: ProjectPayloadSchema.Type,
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

/** One discoverable template surface; reads share a snapshot and writes use the Studio repository. */
// Schema preparation must not split the previously synchronous registration segment.
export const registerTemplateToolsFx = Effect.fn("registerTemplateToolsFx")(function* ({
	server,
	readProjectFx,
	repository,
	notifyProjectChangedFn,
	runToolFn,
}: {
	readonly server: McpServer;
	readonly readProjectFx: () => Effect.Effect<
		ProjectPayloadSchema.Type,
		unknown,
		ProjectRepository
	>;
	readonly repository: ProjectRepository.Service;
	readonly notifyProjectChangedFn: (projectId: string) => void;
	readonly runToolFn: (
		effect: Effect.Effect<string, unknown, ProjectRepository>,
	) => Promise<CallToolResult>;
}) {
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
			annotations: StudioToolAnnotations.readOnly,
			description:
				"Find Template UIDs, titles, dimensions, placement counts and revision. Cells/blockers: template_read (format text); complete JSON: template_read (format json).",
			inputSchema: yield* createCatalogInputSchemaFx(TemplateCollectionInputSchema),
		},
		async (input) =>
			runToolFn(
				readProjectFx().pipe(Effect.map((project) => readCollectionTextFn(project, input))),
			),
	);
	server.registerTool(
		"template_read",
		{
			annotations: StudioToolAnnotations.readOnly,
			description:
				"Read one Template and revision: text map, placements and deletion blockers; json for complete {revision,template}. Large maps are omitted; placements remain. Prefer edit_template_cells for local changes.",
			inputSchema: yield* createCatalogInputSchemaFx(TemplateReadInputSchema),
		},
		async ({ templateUid, format }) =>
			runToolFn(
				readProjectFx().pipe(
					Effect.flatMap((project) =>
						format === "text"
							? readDetailTextFx(project, templateUid)
							: readTemplateFx(project, templateUid).pipe(
									Effect.map((template) =>
										JSON.stringify({
											revision: project.revision,
											template,
										}),
									),
								),
					),
				),
			),
	);
	server.registerTool(
		"create_template",
		{
			annotations: StudioToolAnnotations.guardedCreate,
			description: `Create a Template with generated UID at current revision. Omitted dimensions use fallback; omitted board is empty. Input schema: ${JSON.stringify(yield* resolveSchemaIdFx(CreateTemplateInputSchema))}.`,
			inputSchema: yield* createCatalogInputSchemaFx(JsonToolInputSchema),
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
			annotations: StudioToolAnnotations.guardedReplace,
			description: `Patch a Template at revision from template_read (format json); board replaces all cells, omitted fields stay unchanged. Shrinking rejects stranded cells. Input schema: ${JSON.stringify(yield* resolveSchemaIdFx(EditTemplateInputSchema))}.`,
			inputSchema: yield* createCatalogInputSchemaFx(JsonToolInputSchema),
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
			annotations: StudioToolAnnotations.guardedReplace,
			description: `Apply ordered zero-based cell changes at current revision; all validate before one best-effort commit. Input schema: ${JSON.stringify(yield* resolveSchemaIdFx(EditTemplateCellsInputSchema))}.`,
			inputSchema: yield* createCatalogInputSchemaFx(JsonToolInputSchema),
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
			annotations: StudioToolAnnotations.guardedReplace,
			description:
				"Delete an unreferenced Template at revision from template_read (format text). Start assignments, Template outcomes and Inventory destinations block deletion; no cascade or reassignment.",
			inputSchema: yield* createCatalogInputSchemaFx(DeleteTemplateInputSchema),
		},
		async (input) =>
			runToolFn(
				runMutationFx({
					type: "delete",
					input,
				}),
			),
	);
}, Effect.uninterruptible);
