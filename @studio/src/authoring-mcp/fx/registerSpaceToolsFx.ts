// long-file: 373 lines; one Space MCP tool surface: collection, read with its cell map, create, edit, cell edits and delete share the Space input schemas and one project snapshot read.
import { OpaqueIdSchema } from "~/game-value/schema/OpaqueIdSchema";
import { readMcpJsonResultFn } from "~studio/authoring-mcp/fn/readMcpJsonResultFn";
import { isSpaceCellFn } from "~/space/fn/isSpaceCellFn";
import type { ProjectPayloadSchema } from "~studio/project-authoring/schema/ProjectPayloadSchema";
import { createCatalogInputSchemaFx } from "~studio/authoring-mcp/fx/createCatalogInputSchemaFx";
import { StudioToolAnnotations } from "~studio/authoring-mcp/constant/StudioToolAnnotations";
import { readCollectionPageFn } from "~studio/authoring-mcp/fn/readCollectionPageFn";
import { readSingleLineValueFn } from "~studio/single-line-text/fn/readSingleLineValueFn";
import { Effect } from "effect";
import { z } from "zod";
import type { SpaceSchema } from "~/space/schema/SpaceSchema";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { createFuzzySearchFn } from "~/fuzzy-search/fn/createFuzzySearchFn";

import type { StudioMcpConfigTools } from "~studio/authoring-mcp/type/StudioMcpConfigTools";
import { readSpaceDeleteBlockersFn } from "~studio/space-authoring/fn/readSpaceDeleteBlockersFn";
import { CreateSpaceInputSchema } from "~studio/authoring-mcp/schema/CreateSpaceInputSchema";
import { EditSpaceInputSchema } from "~studio/authoring-mcp/schema/EditSpaceInputSchema";
import { EditSpaceCellsInputSchema } from "~studio/authoring-mcp/schema/EditSpaceCellsInputSchema";
import { JsonToolInputSchema } from "~studio/authoring-mcp/schema/JsonToolInputSchema";
import { parseToolInputJsonFx } from "~studio/authoring-mcp/fx/parseToolInputJsonFx";
import { mutateSpaceFx } from "~studio/authoring-mcp/fx/mutateSpaceFx";
import { resolveSchemaIdFx } from "~studio/authoring-mcp/fx/resolveSchemaIdFx";
import { PositionSchema } from "~/item-location/schema/PositionSchema";
import { SizeSchema } from "~/item-location/schema/SizeSchema";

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
const SpaceReadRegionSchema = z.strictObject({
	...PositionSchema.shape,
	...SizeSchema.shape,
});

const SpaceReadInputSchema = z
	.object({
		spaceUid: IdSchema,
		map: z
			.boolean()
			.default(false)
			.describe(
				"Add the cell map: region, occupied and free counts, map rows and their placement legend.",
			),
		region: SpaceReadRegionSchema.optional().describe(
			"With map: true, crop the map and legend to a rectangle inside the Space using zero-based x/y and positive width/height.",
		),
	})
	.strict()
	.refine(({ map, region }) => map || region === undefined, {
		path: [
			"region",
		],
		message: "region requires map: true.",
	})
	.meta({
		$id: "urn:serakki:schema:mcp:space-read-input",
		title: "Space read input",
		description: "Read a Space by its immutable UID, optionally with its cropped cell map.",
		"x-serakki-canonical-validation": [
			"region requires map: true and must fit the selected Space",
		],
	});
const DeleteSpaceInputSchema = z
	.object({
		spaceUid: IdSchema,
		token: OpaqueIdSchema,
	})
	.strict()
	.meta({
		$id: "urn:serakki:schema:mcp:delete-space-input",
		title: "Delete space input",
		description: "The immutable UID and current project token for guarded deletion.",
	});

const readSpaceFx = Effect.fn("readMcpSpaceFx")(function* (
	project: ProjectPayloadSchema.Type,
	spaceUid: number,
) {
	const space = project.config.spaces?.find((entry) => entry.uid === spaceUid);
	if (space === undefined)
		return yield* Effect.fail(
			new Error(
				`Space ${readSingleLineValueFn(spaceUid)} does not exist. Read space_collection for available UIDs.`,
			),
		);
	return space;
});

const readCollectionResultFn = (
	project: ProjectPayloadSchema.Type & {
		readonly token: string;
	},
	input: SpaceCollectionInputSchema.Type,
) => {
	const { entries, page } = readCollectionPageFn(
		"space_collection",
		input,
		createFuzzySearchFn({
			candidates: (project.config.spaces ?? []).map((space) => ({
				terms: [
					space.uid,
					space.title,
				],
				value: space,
			})),
		})(input.query ?? ""),
	);
	return readMcpJsonResultFn({
		token: project.token,
		...page,
		spaces: entries.map(({ uid, title, width, height, mask, board }) => ({
			uid,
			title,
			width,
			height,
			usableCells: width * height - mask.length,
			placements: board.length,
		})),
	});
};

const readPlacementSymbolFn = (index: number): string => {
	let symbol = "";
	for (let value = index + 1; value > 0; value = Math.floor((value - 1) / 26))
		symbol = String.fromCharCode(65 + ((value - 1) % 26)) + symbol;
	return symbol;
};

/** Rows of one region as unpadded cells joined by single spaces, one token per column; each placement keeps the symbol of its board index across crops. */
const readSpaceMapFn = (
	space: z.infer<typeof SpaceSchema>,
	project: ProjectPayloadSchema.Type,
	region: z.infer<typeof SpaceReadRegionSchema> | undefined,
) => {
	const window = region ?? {
		x: 0,
		y: 0,
		width: space.width,
		height: space.height,
	};
	const { x, y, width, height } = window;
	const containsFn = (cell: PositionSchema.Type) =>
		cell.x >= x && cell.x < x + width && cell.y >= y && cell.y < y + height;
	const disabled =
		region === undefined ? space.mask.length : space.mask.filter(containsFn).length;
	// Spaces and runtime placements occupy one cell per item; artwork scale is visual only.
	const placements = space.board.flatMap((cell, index) =>
		containsFn(cell)
			? [
					{
						...cell,
						symbol: readPlacementSymbolFn(index),
					},
				]
			: [],
	);
	const cells = new Map(
		placements.map((cell) => [
			`${cell.x},${cell.y}`,
			cell.symbol,
		]),
	);
	return {
		region: window,
		occupied: placements.length,
		free: width * height - disabled - placements.length,
		map: Array.from(
			{
				length: height,
			},
			(_, offsetY) =>
				Array.from(
					{
						length: width,
					},
					(_, offsetX) => {
						const position = {
							x: x + offsetX,
							y: y + offsetY,
						};
						return isSpaceCellFn({
							geometry: space,
							position,
						})
							? (cells.get(`${position.x},${position.y}`) ?? ".")
							: "#";
					},
				).join(" "),
		),
		legend: placements.map((cell) => {
			const title = project.config.itemById.get(cell.itemUid)?.title;
			return {
				symbol: cell.symbol,
				itemUid: cell.itemUid,
				...(title === undefined
					? {}
					: {
							title,
						}),
				x: cell.x,
				y: cell.y,
			};
		}),
	};
};

const readSpaceResultFx = Effect.fn("readSpaceResultFx")(function* (
	project: ProjectPayloadSchema.Type & {
		readonly token: string;
	},
	{ spaceUid, map, region }: z.output<typeof SpaceReadInputSchema>,
) {
	const space = yield* readSpaceFx(project, spaceUid);
	if (
		region !== undefined &&
		(region.x + region.width > space.width || region.y + region.height > space.height)
	)
		return yield* Effect.fail(
			new Error(
				`Region must fit Space ${readSingleLineValueFn(spaceUid)} (${space.width} × ${space.height}).`,
			),
		);
	// Preparation derives topology from the authored geometry; the read returns only the authored Space.
	const { topology: _topology, ...authored } = space;
	return readMcpJsonResultFn({
		token: project.token,
		space: authored,
		deletionBlockers: readSpaceDeleteBlockersFn(project.config, spaceUid).map(
			({ path, message }) => ({
				path,
				message,
			}),
		),
		...(map ? readSpaceMapFn(space, project, region) : {}),
	});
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
				"Find Spaces: {token,total,page,totalPages,next?,spaces:[{uid,title,width,height,usableCells,placements}]}. Pass next directly to callTool for the following page. Complete Space, cells and deletion blockers: space_read.",
			inputSchema: yield* createCatalogInputSchemaFx(SpaceCollectionInputSchema),
		},
		async (input) =>
			runToolFn(
				readProjectFx().pipe(
					Effect.map((project) => readCollectionResultFn(project, input)),
				),
			),
	);
	server.registerTool(
		"space_read",
		{
			annotations: StudioToolAnnotations.readOnly,
			description:
				"Read one complete authored Space: {token,space,deletionBlockers:[{path,message}]}. map: true adds region {x,y,width,height}, occupied, free, map rows and legend [{symbol,itemUid,title?,x,y}]: map[i] is row y = region.y + i; cells are unpadded and joined by single spaces, so the j-th token of the row split on single spaces is x = region.x + j (. empty playable, # disabled, letters placements, AA after Z). Optional region crops map and legend at original coordinates. Use the token with edit_space or edit_space_cells.",
			inputSchema: yield* createCatalogInputSchemaFx(SpaceReadInputSchema),
		},
		async (input) =>
			runToolFn(
				readProjectFx().pipe(
					Effect.flatMap((project) => readSpaceResultFx(project, input)),
				),
			),
	);
	server.registerTool(
		"create_space",
		{
			annotations: StudioToolAnnotations.guardedCreate,
			description: `Create a Space with generated UID using the current token. Supply atmosphereUid from atmosphere_collection or a create_atmosphere receipt. Omitted dimensions use project authoring defaults; omitted board is empty. Receipt {spaceUid,token}. Input schema: ${JSON.stringify(yield* resolveSchemaIdFx(CreateSpaceInputSchema))}.`,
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
			description: `Patch a Space using the token from space_read; collections replace their complete field, omitted fields stay unchanged. Shrinking rejects stranded cells. Receipt {spaceUid,token}. Input schema: ${JSON.stringify(yield* resolveSchemaIdFx(EditSpaceInputSchema))}.`,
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
			description: `Apply ordered zero-based cell changes using the current token; all changes validate before one atomic commit; any invalid change rejects the whole batch. Input schema: ${JSON.stringify(yield* resolveSchemaIdFx(EditSpaceCellsInputSchema))}.`,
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
				"Delete an unreferenced Space using the token from space_read, whose deletionBlockers lists what blocks it. Start assignments, Space outcomes and Inventory destinations block deletion; no cascade or reassignment. Receipt {spaceUid,token}.",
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
