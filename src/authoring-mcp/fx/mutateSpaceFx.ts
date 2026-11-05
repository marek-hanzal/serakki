import { isSpaceCellFn } from "~/space/fn/isSpaceCellFn";
import { resizeSpaceMaskFn } from "~/space-authoring/fn/resizeSpaceMaskFn";
import type { ProjectPayloadSchema } from "~/project-authoring/schema/ProjectPayloadSchema";
import { serializeGameConfigFn } from "~/game-config/fn/serializeGameConfigFn";
import { match, P } from "ts-pattern";
import { RuntimeIdentityFx } from "~/runtime-identity/context/RuntimeIdentityFx";
import { Effect } from "effect";
import { SpaceSchema } from "~/space/schema/SpaceSchema";

import type { ProjectRepository } from "~/project-authoring/service/ProjectRepository";
import { readSpaceDeleteBlockersFn } from "~/space-authoring/fn/readSpaceDeleteBlockersFn";
import type { CreateSpaceInputSchema } from "~/authoring-mcp/schema/CreateSpaceInputSchema";
import type { EditSpaceInputSchema } from "~/authoring-mcp/schema/EditSpaceInputSchema";
import type { EditSpaceCellsInputSchema } from "~/authoring-mcp/schema/EditSpaceCellsInputSchema";
import { commitProjectConfigFx } from "~/authoring-mcp/fx/commitProjectConfigFx";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { validateConfigReferencesFn } from "~/game-config-validation/fn/validateConfigReferencesFn";
import { validateItemLineUidsFn } from "~/game-config-validation/fn/validateItemLineUidsFn";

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
					readonly spaceUid: string;
					readonly revision: number;
				};
		  };
}

const editCellsFx = Effect.fn("editSpaceCellsFx")(function* (
	space: SpaceSchema.Type,
	changes: EditSpaceCellsInputSchema.Type["changes"],
	items: ProjectPayloadSchema.Type["config"]["itemById"],
) {
	const board = [
		...space.board,
	];
	for (const [index, change] of changes.entries()) {
		if ((change.type === "place" || change.type === "replace") && !items.has(change.itemUid))
			return yield* Effect.fail(
				new Error(
					`Change ${index + 1}: item ${change.itemUid} does not exist. Use item_collection to find an existing item UID.`,
				),
			);
		const source = change.type === "move" ? change.from : change;
		const destination = change.type === "move" ? change.to : source;
		for (const point of change.type === "move"
			? [
					source,
					destination,
				]
			: [
					source,
				]) {
			if (point.x >= space.width || point.y >= space.height)
				return yield* Effect.fail(
					new Error(
						`Change ${index + 1}: cell (${point.x}, ${point.y}) is outside space ${space.uid} (${space.width} × ${space.height}).`,
					),
				);
		}
		if (
			change.type !== "remove" &&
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
		if (change.type !== "place" && sourceIndex === -1)
			return yield* Effect.fail(
				new Error(
					`Change ${index + 1}: cell (${source.x}, ${source.y}) is empty; ${change.type} requires an existing item.`,
				),
			);
		if (
			(change.type === "place" || change.type === "move") &&
			board.some((cell) => cell.x === destination.x && cell.y === destination.y)
		)
			return yield* Effect.fail(
				new Error(
					`Change ${index + 1}: cell (${destination.x}, ${destination.y}) is occupied; use replace to overwrite it.`,
				),
			);
		match(change)
			.with(
				{
					type: "place",
				},
				(change) => {
					board.push({
						x: change.x,
						y: change.y,
						itemUid: change.itemUid,
					});
				},
			)
			.with(
				{
					type: "replace",
				},
				(change) => {
					board[sourceIndex] = {
						x: change.x,
						y: change.y,
						itemUid: change.itemUid,
					};
				},
			)
			.with(
				{
					type: "move",
				},
				(change) => {
					board[sourceIndex] = {
						...board[sourceIndex]!,
						...change.to,
					};
				},
			)
			.with(
				{
					type: "remove",
				},
				() => {
					board.splice(sourceIndex, 1);
				},
			)
			.exhaustive();
	}
	return board;
});

/** Plans one space candidate, validates it, then uses the Studio's revision-guarded commit. */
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
	const { revision } = change.input;
	if (revision !== project.revision)
		return yield* Effect.fail(
			new Error(
				`Revision ${revision} is stale; the open project is at revision ${project.revision}. Read space_read (format text) or space_read (format json) again before editing.`,
			),
		);
	const spaces = project.config.spaces ?? [];
	const uid = change.type === "create" ? yield* yield* RuntimeIdentityFx : change.input.spaceUid;
	const previous = spaces.find((space) => space.uid === uid);
	if (change.type === "create" && previous !== undefined)
		return yield* Effect.fail(new Error(`Space UID ${uid} already exists; retry creation.`));
	if (change.type !== "create" && previous === undefined)
		return yield* Effect.fail(
			new Error(`Space ${uid} does not exist. Read space_collection for available UIDs.`),
		);
	let next: SpaceSchema.Type | undefined = yield* match(change)
		.with(
			{
				type: "create",
			},
			({ input }) =>
				Effect.succeed({
					uid,
					title: input.title,
					atmosphereUid: input.atmosphereUid,
					width: input.width ?? project.config.meta.board.width,
					height: input.height ?? project.config.meta.board.height,
					board: input.board,
					mask: input.mask,
					origin: input.origin,
					conditions: input.conditions,
					lines: input.lines,
					reactions: input.reactions,
					interval: input.interval,
					lifetime: input.lifetime,
				}),
		)
		.with(
			{
				type: "edit",
			},
			({ input }) =>
				Effect.succeed({
					...previous!,
					...input.patch,
					origin:
						input.patch.origin === null
							? undefined
							: (input.patch.origin ?? previous!.origin),
					reactions:
						input.patch.reactions === null
							? undefined
							: (input.patch.reactions ?? previous!.reactions),
					interval:
						input.patch.interval === null
							? undefined
							: (input.patch.interval ?? previous!.interval),
					lifetime:
						input.patch.lifetime === null
							? undefined
							: (input.patch.lifetime ?? previous!.lifetime),
					mask:
						input.patch.mask ??
						resizeSpaceMaskFn({
							mask: previous!.mask,
							width: input.patch.width ?? previous!.width,
							height: input.patch.height ?? previous!.height,
						}),
				}),
		)
		.with(
			{
				type: "cells",
			},
			({ input }) =>
				editCellsFx(previous!, input.changes, project.config.itemById).pipe(
					Effect.map((board) => ({
						...previous!,
						board,
					})),
				),
		)
		.with(
			{
				type: "delete",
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
										(entry) => `- ${entry.path.join(".")}: ${entry.message}`,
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
					`Invalid space ${uid}: ${parsed.error.issues.map((issue) => `${issue.path.join(".")}: ${issue.message}`).join("; ")}`,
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
		...serializeGameConfigFn(project.config),
		spaces:
			change.type === "create"
				? [
						...spaces,
						candidate!,
					]
				: spaces.flatMap((space) =>
						match({
							selected: space.uid === uid,
							candidate,
						})
							.with(
								{
									selected: false,
								},
								() => [
									space,
								],
							)
							.with(
								{
									candidate: undefined,
								},
								() => [],
							)
							.with(
								{
									candidate: P.nonNullable,
								},
								({ candidate }) => [
									candidate,
								],
							)
							.exhaustive(),
					),
	};
	if (candidate !== undefined) {
		const spaceIndex = config.spaces.findIndex((space) => space.uid === uid);
		const prepared = prepareGameConfigFn(config);
		const provenance = {
			itemSourceById: new Map<string, string>(),
		};
		const issues = [
			...validateConfigReferencesFn({
				config: prepared,
				provenance,
			}),
			...validateItemLineUidsFn({
				config: prepared,
				provenance,
			}),
		].filter((issue) => issue.path?.[0] === "spaces" && issue.path[1] === spaceIndex);
		if (issues.length > 0)
			return yield* Effect.fail(
				new Error(
					issues.map((issue) => `${issue.path?.join(".")}: ${issue.message}`).join("; "),
				),
			);
	}
	const commit = yield* commitProjectConfigFx({
		config,
		project,
		repository,
		revision,
		notifyProjectChangedFn,
	});
	return [
		match(change.type)
			.with("delete", () => "Deleted space.")
			.with("create", () => "Created space.")
			.with("edit", "cells", () => "Edited space.")
			.exhaustive(),
		`UID: ${uid}`,
		`Revision: ${commit.revision}`,
		...(candidate === undefined
			? []
			: [
					`Board: ${candidate.width} × ${candidate.height}; usable: ${candidate.width * candidate.height - candidate.mask.length}; items: ${candidate.board.length}`,
				]),
	].join("\n");
});
