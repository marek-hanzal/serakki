import { readAuthoringTextResultFn } from "~/authoring-mcp/fn/readAuthoringTextResultFn";
import type { CallToolResult } from "@modelcontextprotocol/server";
import { readStaleProjectReadResultFn } from "~/authoring-mcp/fn/readStaleProjectReadResultFn";
import { ProjectDetailTokenSchema } from "~/authoring-mcp/schema/ProjectDetailTokenSchema";
import { readStaleCollectionPageResultFn } from "~/authoring-mcp/fn/readStaleCollectionPageResultFn";
import { CollectionPageTokenSchema } from "~/authoring-mcp/schema/CollectionPageTokenSchema";
import { formatDiagnosticPathFn } from "~/game-config-diagnostic/fn/formatDiagnosticPathFn";
import { formatMcpToolCallFn } from "~/authoring-mcp/fn/formatMcpToolCallFn";
import { isSpaceCellFn } from "~/space/fn/isSpaceCellFn";
import type { ProjectPayloadSchema } from "~/project-authoring/schema/ProjectPayloadSchema";
import { createCatalogInputSchemaFx } from "~/authoring-mcp/fx/createCatalogInputSchemaFx";
import { StudioToolAnnotations } from "~/authoring-mcp/constant/StudioToolAnnotations";
import { readCollectionPageCallsFn } from "~/authoring-mcp/fn/readCollectionPageCallsFn";
import { readCollectionPageResultFn } from "~/authoring-mcp/fn/readCollectionPageResultFn";
import { readSingleLineValueFn } from "~/game-config-diagnostic/fn/readSingleLineValueFn";
import { Effect } from "effect";
import { match, P } from "ts-pattern";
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
import { PositionSchema } from "~/item-location/schema/PositionSchema";
import { SizeSchema } from "~/item-location/schema/SizeSchema";

const SpaceCollectionInputSchema = z
	.object({
		token: CollectionPageTokenSchema,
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
		token: ProjectDetailTokenSchema,
		collection: SpaceCollectionInputSchema.pick({
			query: true,
			limit: true,
		})
			.optional()
			.describe("Original collection filters and limit for a stale Read restart."),
		format: z.enum([
			"text",
			"json",
		]),
		spaceUid: IdSchema,
		region: SpaceReadRegionSchema.optional().describe(
			"Text only. Select a rectangle inside the Space using zero-based x/y and positive width/height.",
		),
	})
	.strict()
	.refine(({ format, region }) => format === "text" || region === undefined, {
		path: [
			"region",
		],
		message: "region requires format: text.",
	})
	.meta({
		$id: "urn:serakki:schema:mcp:space-read-input",
		title: "Space read input",
		description: "Read a Space by its immutable UID, optionally cropping the text map.",
		"x-serakki-canonical-validation": [
			"region requires format: text and must fit the selected Space",
		],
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
	const stale = readStaleCollectionPageResultFn("space_collection", input, project.token);
	if (stale !== undefined) return stale;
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
	const { calls: navigation, pageLines } = readCollectionPageCallsFn(
		"space_collection",
		input,
		project.token,
		Math.ceil(matches.length / input.limit),
	);
	const rows = entries.map((space) => ({
		space,
		read: {
			name: "space_read",
			arguments: {
				token: project.token,
				collection: {
					query: input.query?.trim(),
					limit: input.limit,
				},
				spaceUid: space.uid,
				format: "text",
			},
		},
	}));
	const text = [
		`Project: ${readSingleLineValueFn(project.config.meta.title)} [${readSingleLineValueFn(project.projectId)}]`,
		`Token: ${project.token}`,
		`Spaces: ${spaces.length}; matched: ${matches.length}; page: ${input.page}; returned: ${entries.length}`,
		...rows.map(
			({ space, read }) =>
				`- ${readSingleLineValueFn(space.title)} [${readSingleLineValueFn(space.uid)}] | ${space.width} × ${space.height} | usable: ${space.width * space.height - space.mask.length} | items: ${space.board.length}\n  Read: ${formatMcpToolCallFn(read)}`,
		),
		...pageLines,
	].join("\n");
	return readCollectionPageResultFn(
		text,
		project.token,
		navigation,
		entries.map(({ uid, title, width, height, mask, board }) => ({
			uid,
			title,
			width,
			height,
			usableCells: width * height - mask.length,
			placements: board.length,
		})),
		rows.map(({ read }) => read),
	);
};

const readPlacementSymbolFn = (index: number): string => {
	let symbol = "";
	for (let value = index + 1; value > 0; value = Math.floor((value - 1) / 26))
		symbol = String.fromCharCode(65 + ((value - 1) % 26)) + symbol;
	return symbol;
};

const readBoardTextFn = (
	space: SpaceSchema.Type,
	project: ProjectPayloadSchema.Type,
	region: z.infer<typeof SpaceReadRegionSchema> | undefined,
): string[] => {
	const { x, y, width, height } = region ?? {
		x: 0,
		y: 0,
		width: space.width,
		height: space.height,
	};
	const endX = x + width;
	const endY = y + height;
	const containsFn = (cell: PositionSchema.Type) =>
		cell.x >= x && cell.x < endX && cell.y >= y && cell.y < endY;
	const disabled =
		region === undefined ? space.mask.length : space.mask.filter(containsFn).length;
	const total = width * height - disabled;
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
	const text = [
		...(region === undefined
			? []
			: [
					`Region: X ${x}–${endX - 1}, Y ${y}–${endY - 1}`,
				]),
		`Occupied: ${placements.length} / ${total}`,
		`Free: ${total - placements.length}`,
	];
	const cells = new Map(
		placements.map((cell) => [
			`${cell.x},${cell.y}`,
			cell.symbol,
		]),
	);
	const columnWidth = Math.max(String(endX - 1).length, placements.at(-1)?.symbol.length ?? 1);
	const rowWidth = String(endY - 1).length;
	text.push(
		"Coordinates: zero-based; X increases left to right; Y increases top to bottom.",
		"```text",
		`${"x".padStart(rowWidth)}  ${Array.from(
			{
				length: width,
			},
			(_, offsetX) => String(x + offsetX).padStart(columnWidth),
		).join(" ")}`,
		"y",
	);
	for (let rowY = y; rowY < endY; rowY++) {
		const row = Array.from(
			{
				length: width,
			},
			(_, offsetX) => {
				const columnX = x + offsetX;
				return (
					isSpaceCellFn({
						geometry: space,
						position: {
							x: columnX,
							y: rowY,
						},
					})
						? (cells.get(`${columnX},${rowY}`) ?? ".")
						: "#"
				).padStart(columnWidth);
			},
		);
		text.push(`${String(rowY).padStart(rowWidth)}  ${row.join(" ")}`);
	}
	text.push("```");
	text.push("Legend: . = empty playable cell; # = disabled cell");
	for (const cell of placements) {
		const item = project.config.itemById.get(cell.itemUid);
		text.push(
			`- ${cell.symbol} = ${readSingleLineValueFn(item?.title ?? "Missing item")} [${readSingleLineValueFn(`item:${cell.itemUid}`)}] @ (${cell.x},${cell.y})`,
		);
	}
	return text;
};

const readDetailTextFx = Effect.fn("readSpaceDetailTextFx")(function* (
	project: ProjectPayloadSchema.Type & {
		readonly token: string;
	},
	spaceUid: string,
	region: z.infer<typeof SpaceReadRegionSchema> | undefined,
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
	const blockers = readSpaceDeleteBlockersFn(project.config, spaceUid);
	const atmosphereTitle =
		project.config.atmospheres.find((entry) => entry.uid === space.atmosphereUid)?.title ??
		"Missing atmosphere";
	const formatTimerFn = (timer: SpaceSchema.Type["interval" | "lifetime"]) => {
		if (timer === undefined) return "none";
		const duration = match(timer)
			.with(
				{
					intervalMs: P.select(P.number),
				},
				(intervalMs) => intervalMs,
			)
			.with(
				{
					durationMs: P.select(P.number),
				},
				(durationMs) => durationMs,
			)
			.exhaustive();
		const action = match(timer)
			.with(
				{
					type: "sequence",
				},
				({ outcome }) => `${outcome.length} Outcomes`,
			)
			.with(
				{
					type: "roll",
				},
				({ roll }) => `${roll.length} Rolls`,
			)
			.with(
				{
					type: "roll-set",
				},
				({ sets }) => `${sets.length} Weighted sets`,
			)
			.otherwise(({ lines }) => `${lines.length} Lines`);
		return `${duration} ms (${action})`;
	};
	return [
		`Space: ${readSingleLineValueFn(space.title)} [${readSingleLineValueFn(space.uid)}]`,
		`Project: ${readSingleLineValueFn(project.config.meta.title)} [${readSingleLineValueFn(project.projectId)}]`,
		`Token: ${project.token}`,
		`Board: ${space.width} × ${space.height}; items: ${space.board.length}`,
		`Atmosphere: ${readSingleLineValueFn(atmosphereTitle)} [${readSingleLineValueFn(space.atmosphereUid)}]`,
		`Execution origin: (${space.origin?.x ?? Math.floor(space.width / 2)},${space.origin?.y ?? Math.floor(space.height / 2)})${space.origin === undefined ? " (geometry center)" : " (explicit)"}; no Item Self`,
		`Behavior: ${space.reactions?.length ?? 0} Reactions; Interval: ${formatTimerFn(space.interval)}; Lifetime: ${formatTimerFn(space.lifetime)}`,
		...readBoardTextFn(space, project, region),
		`Deletion blockers: ${blockers.length}`,
		...blockers.map(
			({ path, message }) =>
				`- ${formatDiagnosticPathFn(path)}: ${readSingleLineValueFn(message)}`,
		),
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
				"Find Space UIDs, titles, dimensions, playable-cell counts, placement counts and a project token. Pass structuredContent.reads entries or previous/continue directly to callTool. Cells/blockers: space_read (format text); complete JSON: space_read (format json).",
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
				"Read one Space and the project token. Text shows the map, origin, behavior and deletion blockers; optional region {x,y,width,height} crops the map and legend at original coordinates. JSON returns complete {token,space}. Use the token with edit_space_cells for local Board changes.",
			inputSchema: yield* createCatalogInputSchemaFx(SpaceReadInputSchema),
		},
		async ({ spaceUid, format, region, token, collection }) =>
			runToolFn(
				readProjectFx().pipe(
					Effect.flatMap((project): Effect.Effect<string | CallToolResult, Error> => {
						const stale = readStaleProjectReadResultFn(token, project.token, {
							name: "space_collection",
							arguments:
								collection === undefined
									? {
											query: spaceUid,
										}
									: {
											...collection,
											page: 1,
										},
						});
						if (stale !== undefined) return Effect.succeed(stale);
						const textFx =
							format === "text"
								? readDetailTextFx(project, spaceUid, region)
								: readSpaceFx(project, spaceUid).pipe(
										Effect.map((space) =>
											JSON.stringify({
												token: project.token,
												space,
											}),
										),
									);
						return textFx.pipe(
							Effect.map((text) => readAuthoringTextResultFn(text, project.token)),
						);
					}),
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
