import { isSpaceCellFn } from "~/space/fn/isSpaceCellFn";
import type { ProjectPayloadSchema } from "~/project-authoring/schema/ProjectPayloadSchema";
import { createCatalogInputSchemaFx } from "~/authoring-mcp/fx/createCatalogInputSchemaFx";
import { StudioToolAnnotations } from "~/authoring-mcp/constant/StudioToolAnnotations";
import { Effect } from "effect";
import { z } from "zod";
import type { SpaceSchema } from "~/space/schema/SpaceSchema";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { createFuzzySearchFn } from "~/fuzzy-search/fn/createFuzzySearchFn";

import type { StudioMcpConfigTools } from "~/authoring-mcp/type/StudioMcpConfigTools";
import { readSpaceDeleteBlockersFn } from "~/space-authoring/fn/readSpaceDeleteBlockersFn";
import { CreateSpaceInputSchema } from "~/authoring-mcp/schema/CreateSpaceInputSchema";
import { EditSpaceInputSchema } from "~/authoring-mcp/schema/EditSpaceInputSchema";
import { EditSpaceCellsInputSchema } from "~/authoring-mcp/schema/EditSpaceCellsInputSchema";
import { JsonToolInputSchema } from "~/authoring-mcp/schema/JsonToolInputSchema";
import { parseToolInputJsonFx } from "~/authoring-mcp/fx/parseToolInputJsonFx";
import { mutateSpaceFx } from "~/authoring-mcp/fx/mutateSpaceFx";
import { resolveSchemaIdFx } from "~/authoring-mcp/fx/resolveSchemaIdFx";

const SpaceCollectionInputSchema = z
	.object({
		page: z.number().int().min(1).default(1),
		limit: z.number().int().min(1).max(100).default(25),
		query: z.string().optional().describe("Optional fuzzy search across space UID and title."),
	})
	.strict()
	.meta({
		$id: "urn:serakki:schema:mcp:space-collection-input",
		title: "Space collection input",
		description: "Pagination and UID/title search for board spaces.",
	});
type SpaceCollectionInputSchema = typeof SpaceCollectionInputSchema;
namespace SpaceCollectionInputSchema {
	export type Type = z.output<SpaceCollectionInputSchema>;
}
const SpaceReadInputSchema = z
	.object({
		format: z.enum([
			"text",
			"json",
		]),
		spaceUid: IdSchema,
	})
	.strict()
	.meta({
		$id: "urn:serakki:schema:mcp:space-read-input",
		title: "Space read input",
		description: "The immutable space UID returned by space_collection.",
	});
const DeleteSpaceInputSchema = z
	.object({
		spaceUid: IdSchema,
		token: IdSchema,
	})
	.strict()
	.meta({
		$id: "urn:serakki:schema:mcp:delete-space-input",
		title: "Delete space input",
		description: "The immutable UID and current project token for guarded deletion.",
	});

const readSpaceFx = Effect.fn("readMcpSpaceFx")(function* (
	project: ProjectPayloadSchema.Type,
	spaceUid: string,
) {
	const space = project.config.spaces?.find((entry) => entry.uid === spaceUid);
	if (space === undefined)
		return yield* Effect.fail(
			new Error(
				`Space ${spaceUid} does not exist. Read space_collection for available UIDs.`,
			),
		);
	return space;
});

const readCollectionTextFn = (
	project: ProjectPayloadSchema.Type & {
		readonly token: string;
	},
	input: SpaceCollectionInputSchema.Type,
) => {
	const spaces = project.config.spaces ?? [];
	const matches = createFuzzySearchFn({
		candidates: spaces.map((space) => ({
			terms: [
				space.uid,
				space.title,
			],
			value: space,
		})),
	})(input.query ?? "");
	const entries = matches.slice((input.page - 1) * input.limit, input.page * input.limit);
	return [
		`Project: ${project.config.meta.title} [${project.projectId}]`,
		`Token: ${project.token}`,
		`Spaces: ${spaces.length}; matched: ${matches.length}; page: ${input.page}; returned: ${entries.length}`,
		...entries.map(
			(space) =>
				`- ${space.title} [${space.uid}] | ${space.width} × ${space.height} | usable: ${space.width * space.height - space.mask.length} | items: ${space.board.length}`,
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

const readBoardTextFn = (space: SpaceSchema.Type, project: ProjectPayloadSchema.Type): string[] => {
	const total = space.width * space.height - space.mask.length;
	// Spaces and runtime placements occupy one cell per item; artwork scale is visual only.
	const placements = space.board.map((cell, index) => ({
		...cell,
		symbol: readPlacementSymbolFn(index),
	}));
	const text = [
		`Occupied: ${placements.length} / ${total}`,
		`Free: ${total - placements.length}`,
	];
	const cells = new Map(
		placements.map((cell) => [
			`${cell.x},${cell.y}`,
			cell.symbol,
		]),
	);
	const columnWidth = Math.max(
		String(space.width - 1).length,
		readPlacementSymbolFn(Math.max(0, placements.length - 1)).length,
	);
	const rowWidth = String(space.height - 1).length;
	text.push(
		"Coordinates: zero-based; X increases left to right; Y increases top to bottom.",
		"```text",
		`${"x".padStart(rowWidth)}  ${Array.from(
			{
				length: space.width,
			},
			(_, x) => String(x).padStart(columnWidth),
		).join(" ")}`,
		"y",
	);
	for (let y = 0; y < space.height; y++) {
		const row = Array.from(
			{
				length: space.width,
			},
			(_, x) =>
				(isSpaceCellFn({
					geometry: space,
					position: {
						x,
						y,
					},
				})
					? (cells.get(`${x},${y}`) ?? ".")
					: "#"
				).padStart(columnWidth),
		);
		text.push(`${String(y).padStart(rowWidth)}  ${row.join(" ")}`);
	}
	text.push("```");
	text.push("Legend: . = empty playable cell; # = disabled cell");
	for (const cell of placements) {
		const item = project.config.itemById.get(cell.itemUid);
		text.push(
			`- ${cell.symbol} = ${item?.title ?? "Missing item"} [item:${cell.itemUid}] @ (${cell.x},${cell.y})`,
		);
	}
	return text;
};

const readDetailTextFx = Effect.fn("readSpaceDetailTextFx")(function* (
	project: ProjectPayloadSchema.Type & {
		readonly token: string;
	},
	spaceUid: string,
) {
	const space = yield* readSpaceFx(project, spaceUid);
	const blockers = readSpaceDeleteBlockersFn(project.config, spaceUid);
	return [
		`Space: ${space.title} [${space.uid}]`,
		`Project: ${project.config.meta.title} [${project.projectId}]`,
		`Token: ${project.token}`,
		`Board: ${space.width} × ${space.height}; items: ${space.board.length}`,
		`Atmosphere: ${project.config.atmospheres.find((entry) => entry.uid === space.atmosphereUid)?.title ?? "Missing atmosphere"} [${space.atmosphereUid}]`,
		`Execution origin: (${space.origin?.x ?? Math.floor(space.width / 2)},${space.origin?.y ?? Math.floor(space.height / 2)})${space.origin === undefined ? " (geometry center)" : " (explicit)"}; no Item Self`,
		`Behavior: ${space.reactions?.length ?? 0} Reactions; Interval: ${space.interval?.intervalMs ?? "none"} ms (${space.interval?.lines.length ?? 0} Lines); Lifetime: ${space.lifetime?.durationMs ?? "none"} ms (${space.lifetime?.lines.length ?? 0} Lines)`,
		...readBoardTextFn(space, project),
		`Deletion blockers: ${blockers.length}`,
		...blockers.map((entry) => `- ${entry.path.join(".")}: ${entry.message}`),
	].join("\n");
});

/** One discoverable space surface; reads share a snapshot and writes use the Studio repository. */
// Schema preparation must not split the previously synchronous registration segment.
export const registerSpaceToolsFx = Effect.fn("registerSpaceToolsFx")(function* ({
	server,
	readProjectFx,
	writeProjectFx,
	notifyProjectChangedFn,
	runToolFn,
}: StudioMcpConfigTools) {
	const runMutationFx = (change: mutateSpaceFx.Change) =>
		writeProjectFx(change.input.token, (project, repository) =>
			mutateSpaceFx({
				change,
				project,
				repository,
				notifyProjectChangedFn,
			}),
		);
	server.registerTool(
		"space_collection",
		{
			annotations: StudioToolAnnotations.readOnly,
			description:
				"Find Space UIDs, titles, dimensions, playable-cell counts, placement counts and a project token. Cells/blockers: space_read (format text); complete JSON: space_read (format json).",
			inputSchema: yield* createCatalogInputSchemaFx(SpaceCollectionInputSchema),
		},
		async (input) =>
			runToolFn(
				readProjectFx().pipe(Effect.map((project) => readCollectionTextFn(project, input))),
			),
	);
	server.registerTool(
		"space_read",
		{
			annotations: StudioToolAnnotations.readOnly,
			description:
				"Read one Space and the project token: text map, execution origin, behavior summary and deletion blockers; json for complete {token,space}, including local Lines/Conditions/Reactions and schedules. Prefer edit_space_cells for local Board changes.",
			inputSchema: yield* createCatalogInputSchemaFx(SpaceReadInputSchema),
		},
		async ({ spaceUid, format }) =>
			runToolFn(
				readProjectFx().pipe(
					Effect.flatMap((project) =>
						format === "text"
							? readDetailTextFx(project, spaceUid)
							: readSpaceFx(project, spaceUid).pipe(
									Effect.map((space) =>
										JSON.stringify({
											token: project.token,
											space,
										}),
									),
								),
					),
				),
			),
	);
	server.registerTool(
		"create_space",
		{
			annotations: StudioToolAnnotations.guardedCreate,
			description: `Create a Space with generated UID using the current token. Supply atmosphereUid from atmosphere_collection or a create_atmosphere receipt. Omitted dimensions use project authoring defaults; omitted board is empty. The success receipt includes spaceUid and token in structuredContent. Input schema: ${JSON.stringify(yield* resolveSchemaIdFx(CreateSpaceInputSchema))}.`,
			inputSchema: yield* createCatalogInputSchemaFx(JsonToolInputSchema),
		},
		async ({ input }) =>
			runToolFn(
				parseToolInputJsonFx(input, CreateSpaceInputSchema).pipe(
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
		"edit_space",
		{
			annotations: StudioToolAnnotations.guardedReplace,
			description: `Patch a Space using the token from space_read (format json); collections replace their complete field, omitted fields stay unchanged. Optional origin/interval/lifetime/reactions accept null to clear. Local Line references retain their exact UIDs. Space has no Item Self or Inventory owner; unsupported operations reject canonical admission. Shrinking rejects stranded cells. Input schema: ${JSON.stringify(yield* resolveSchemaIdFx(EditSpaceInputSchema))}.`,
			inputSchema: yield* createCatalogInputSchemaFx(JsonToolInputSchema),
		},
		async ({ input }) =>
			runToolFn(
				parseToolInputJsonFx(input, EditSpaceInputSchema).pipe(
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
		"edit_space_cells",
		{
			annotations: StudioToolAnnotations.guardedReplace,
			description: `Apply ordered zero-based cell changes using the current token; all validate before one best-effort commit. Input schema: ${JSON.stringify(yield* resolveSchemaIdFx(EditSpaceCellsInputSchema))}.`,
			inputSchema: yield* createCatalogInputSchemaFx(JsonToolInputSchema),
		},
		async ({ input }) =>
			runToolFn(
				parseToolInputJsonFx(input, EditSpaceCellsInputSchema).pipe(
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
		"delete_space",
		{
			annotations: StudioToolAnnotations.guardedReplace,
			description:
				"Delete an unreferenced Space using the token from space_read (format text). Start assignments, Space outcomes and Inventory destinations block deletion; no cascade or reassignment.",
			inputSchema: yield* createCatalogInputSchemaFx(DeleteSpaceInputSchema),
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
