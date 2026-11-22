// long-file: 461 lines; one Space mutation tool: the create, edit, cell-edit and delete changes share one project read, UID allocation, reference validation and config commit.
import type { z } from "zod";
import { readProjectOwnedUidsFn } from "~studio/game-config-source/fn/readProjectOwnedUidsFn";
import { allocateProjectUidFx } from "~studio/project-authoring/fx/allocateProjectUidFx";
import { formatDiagnosticPathFn } from "~studio/game-config-diagnostic/fn/formatDiagnosticPathFn";
import { isSpaceCellFn } from "~/space/fn/isSpaceCellFn";
import { resizeSpaceMaskFn } from "~studio/space-authoring/fn/resizeSpaceMaskFn";
import type { ProjectPayloadSchema } from "~studio/project-authoring/schema/ProjectPayloadSchema";
import { serializeGameConfigFn } from "~/game-config/fn/serializeGameConfigFn";
import { isMatching, match, P } from "ts-pattern";
import { Effect } from "effect";
import { SpaceSchema } from "~/space/schema/SpaceSchema";

import type { ProjectRepository } from "~studio/project-authoring/service/ProjectRepository";
import { readSpaceDeleteBlockersFn } from "~studio/space-authoring/fn/readSpaceDeleteBlockersFn";
import type { CreateSpaceInputSchema } from "~studio/authoring-mcp/schema/CreateSpaceInputSchema";
import type { EditSpaceInputSchema } from "~studio/authoring-mcp/schema/EditSpaceInputSchema";
import type { EditSpaceCellsInputSchema } from "~studio/authoring-mcp/schema/EditSpaceCellsInputSchema";
import { commitProjectConfigFx } from "~studio/authoring-mcp/fx/commitProjectConfigFx";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { validateConfigReferencesFn } from "~studio/game-config-validation/fn/validateConfigReferencesFn";

export namespace mutateSpaceFx {
	export type Change =
		| {
				readonly type: "create";
				readonly input: CreateSpaceInputSchema.Type;
		  }
		| {
				readonly type: "edit";
				readonly input: EditSpaceInputSchema.Type;
		  }
		| {
				readonly type: "cells";
				readonly input: EditSpaceCellsInputSchema.Type;
		  }
		| {
				readonly type: "delete";
				readonly input: {
					readonly spaceUid: number;
					readonly token: string;
				};
		  };
}

const editCellsFx = Effect.fn("editSpaceCellsFx")(function* (
	space: z.infer<typeof SpaceSchema>,
	changes: EditSpaceCellsInputSchema.Type["changes"],
	items: ProjectPayloadSchema.Type["config"]["itemById"],
) {
	const board = [
		...space.board,
	];
	for (const [index, change] of changes.entries()) {
		if (
			isMatching(
				{
					type: P.union("place", "replace"),
				},
				change,
			) &&
			!items.has(change.itemUid)
		)
			return yield* Effect.fail(
				new Error(
					`Change ${index + 1}: item ${change.itemUid} does not exist. Use item_collection to find an existing item UID.`,
				),
			);
		const { source, destination, points } = match(change)
			.with(
				{
					type: "move",
				},
				({ from, to }) => ({
					source: from,
					destination: to,
					points: [
						from,
						to,
					],
				}),
			)
			.otherwise((source) => ({
				source,
				destination: source,
				points: [
					source,
				],
			}));
		for (const point of points) {
			if (point.x >= space.width || point.y >= space.height)
				return yield* Effect.fail(
					new Error(
						`Change ${index + 1}: cell (${point.x}, ${point.y}) is outside space ${space.uid} (${space.width} × ${space.height}).`,
					),
				);
		}
		if (
			!isMatching(
				{
					type: "remove",
				},
				change,
			) &&
			!isSpaceCellFn({
				geometry: space,
				position: destination,
			})
		)
			return yield* Effect.fail(
				new Error(
					`Change ${index + 1}: cell (${destination.x}, ${destination.y}) is disabled in space ${space.uid}.`,
				),
			);
		const sourceIndex = board.findIndex((cell) => cell.x === source.x && cell.y === source.y);
		const operation = match({
			change,
			cell: board[sourceIndex],
		})
			.with(
				{
					change: {
						type: "place",
					},
				},
				(operation) => operation,
			)
			.with(
				{
					cell: P.nonNullable,
				},
				(operation) => operation,
			)
			.otherwise(() => undefined);
		if (operation === undefined)
			return yield* Effect.fail(
				new Error(
					`Change ${index + 1}: cell (${source.x}, ${source.y}) is empty; ${change.type} requires an existing item.`,
				),
			);
		if (
			isMatching(
				{
					type: P.union("place", "move"),
				},
				change,
			) &&
			board.some((cell) => cell.x === destination.x && cell.y === destination.y)
		)
			return yield* Effect.fail(
				new Error(
					`Change ${index + 1}: cell (${destination.x}, ${destination.y}) is occupied; use replace to overwrite it.`,
				),
			);
		match(operation)
			.with(
				{
					change: {
						type: "place",
					},
				},
				({ change }) => {
					board.push({
						x: change.x,
						y: change.y,
						itemUid: change.itemUid,
					});
				},
			)
			.with(
				{
					change: {
						type: "replace",
					},
				},
				({ change }) => {
					board[sourceIndex] = {
						x: change.x,
						y: change.y,
						itemUid: change.itemUid,
					};
				},
			)
			.with(
				{
					change: {
						type: "move",
					},
				},
				({ change, cell }) => {
					board[sourceIndex] = {
						...cell,
						...change.to,
					};
				},
			)
			.with(
				{
					change: {
						type: "remove",
					},
				},
				() => {
					board.splice(sourceIndex, 1);
				},
			)
			.exhaustive();
	}
	return board;
});

/** Plans one space candidate, validates it, then uses the Studio's guarded commit. */
export const mutateSpaceFx = Effect.fn("mutateSpaceFx")(function* ({
	change,
	project,
	repository,
	notifyProjectChangedFn,
}: {
	readonly change: mutateSpaceFx.Change;
	readonly project: ProjectPayloadSchema.Type;
	readonly repository: ProjectRepository.Service;
	readonly notifyProjectChangedFn: (projectId: string) => void;
}) {
	const authored = serializeGameConfigFn(project.config);
	const spaces = authored.spaces;
	const uid = yield* match(change)
		.with(
			{
				type: "create",
			},
			() =>
				allocateProjectUidFx(
					new Set(
						readProjectOwnedUidsFn(
							project.config,
							project.resources.map(({ uid }) => uid),
						),
					),
				),
		)
		.otherwise(({ input }) => Effect.succeed(input.spaceUid));
	const previous = spaces.find((space) => space.uid === uid);
	let next: z.infer<typeof SpaceSchema> | undefined = yield* match({
		change,
		previous,
	})
		.with(
			{
				change: {
					type: "create",
				},
				previous: P.nonNullable,
			},
			() => Effect.fail(new Error(`Space UID ${uid} already exists; retry creation.`)),
		)
		.with(
			{
				change: {
					type: "create",
				},
			},
			({ change: { input } }) =>
				Effect.succeed({
					uid,
					title: input.title,
					...(input.description === undefined
						? {}
						: {
								description: input.description,
							}),
					atmosphereUid: input.atmosphereUid,
					width: input.width ?? project.config.meta.defaultSpaceSize.width,
					height: input.height ?? project.config.meta.defaultSpaceSize.height,
					board: input.board,
					mask: input.mask,
				}),
		)
		.with(
			{
				previous: undefined,
			},
			() =>
				Effect.fail(
					new Error(
						`Space ${uid} does not exist. Read space_collection for available UIDs.`,
					),
				),
		)
		.with(
			{
				change: {
					type: "edit",
				},
				previous: P.nonNullable,
			},
			({ change: { input }, previous }) => {
				// A null patch description removes the key before canonical validation.
				const { description: patched, ...patch } = input.patch;
				const { description: _previous, ...kept } = previous;
				const description = patched === null ? undefined : (patched ?? previous.description);
				return Effect.succeed({
					...kept,
					...patch,
					...(description === undefined
						? {}
						: {
								description,
							}),
					mask:
						patch.mask ??
						resizeSpaceMaskFn({
							mask: previous.mask,
							width: patch.width ?? previous.width,
							height: patch.height ?? previous.height,
						}),
				});
			},
		)
		.with(
			{
				change: {
					type: "cells",
				},
				previous: P.nonNullable,
			},
			({ change: { input }, previous }) =>
				editCellsFx(previous, input.changes, project.config.itemById).pipe(
					Effect.map((board) => ({
						...previous,
						board,
					})),
				),
		)
		.with(
			{
				change: {
					type: "delete",
				},
				previous: P.nonNullable,
			},
			() =>
				Effect.gen(function* () {
					const blockers = readSpaceDeleteBlockersFn(project.config, uid);
					if (blockers.length > 0)
						return yield* Effect.fail(
							new Error(
								[
									`Space ${uid} is referenced. Update these references before deleting:`,
									...blockers.map(
										(entry) =>
											`- ${formatDiagnosticPathFn(entry.path)}: ${entry.message}`,
									),
								].join("\n"),
							),
						);
					return undefined;
				}),
		)
		.exhaustive();
	if (next !== undefined) {
		const parsed = SpaceSchema.safeParse(next);
		if (!parsed.success)
			return yield* Effect.fail(
				new Error(
					`Invalid space ${uid}: ${parsed.error.issues.map((issue) => `${formatDiagnosticPathFn(issue.path)}: ${issue.message}`).join("; ")}`,
				),
			);
		next = parsed.data;
		// The repository permits unfinished projects. Validate this space's item references only.
		for (const cell of next.board) {
			if (!project.config.itemById.has(cell.itemUid))
				return yield* Effect.fail(
					new Error(
						`Space ${uid}, cell (${cell.x}, ${cell.y}): item ${cell.itemUid} does not exist. Use item_collection to find an existing item UID.`,
					),
				);
		}
	}
	const candidate = next;
	const config = {
		...authored,
		spaces: match({
			candidate,
			previous,
		})
			.with(
				{
					candidate: undefined,
				},
				() => spaces.filter((space) => space.uid !== uid),
			)
			.with(
				{
					candidate: P.nonNullable,
					previous: undefined,
				},
				({ candidate }) => [
					...spaces,
					candidate,
				],
			)
			.with(
				{
					candidate: P.nonNullable,
				},
				({ candidate }) => spaces.map((space) => (space.uid === uid ? candidate : space)),
			)
			.exhaustive(),
	};
	if (candidate !== undefined) {
		const spaceIndex = config.spaces.findIndex((space) => space.uid === uid);
		const prepared = prepareGameConfigFn(config);
		const provenance = {
			itemSourceById: new Map<number, string>(),
		};
		const issues = validateConfigReferencesFn({
			config: prepared,
			provenance,
		}).filter((issue) => issue.path?.[0] === "spaces" && issue.path[1] === spaceIndex);
		if (issues.length > 0)
			return yield* Effect.fail(
				new Error(
					issues
						.map((issue) => `${formatDiagnosticPathFn(issue.path)}: ${issue.message}`)
						.join("; "),
				),
			);
	}
	yield* commitProjectConfigFx({
		config,
		project,
		repository,

		notifyProjectChangedFn,
	});
	const text = [
		match(change.type)
			.with("delete", () => "Deleted space.")
			.with("create", () => "Created space.")
			.with("edit", "cells", () => "Edited space.")
			.exhaustive(),
		`UID: ${uid}`,
		...(candidate === undefined
			? []
			: [
					`Board: ${candidate.width} × ${candidate.height}; usable: ${candidate.width * candidate.height - candidate.mask.length}; items: ${candidate.board.length}`,
				]),
	].join("\n");
	if (change.type !== "create") return text;
	return {
		content: [
			{
				type: "text" as const,
				text,
			},
		],
		structuredContent: {
			spaceUid: uid,
		},
	};
});
