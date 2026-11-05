import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { serializeGameConfigFn } from "~/game-config/fn/serializeGameConfigFn";
import { match } from "ts-pattern";
import { Effect } from "effect";

import type { GameConfig } from "~/game-config/type/GameConfig";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { readDeleteBlockersFn } from "~/item-authoring/fn/readDeleteBlockersFn";
import { ProjectRepositoryError } from "~/project-authoring/error/ProjectRepositoryError";

interface ItemCleanup {
	readonly interactionIndexes: Set<number>;
	readonly lineIndexes: Set<number>;
	readonly productionIndexes: Set<number>;
}

export namespace forceDeleteFx {
	export interface Impact {
		readonly removedLines: ReadonlyArray<{
			readonly ownerItemUid: string;
			readonly lineUid: string;
			readonly title: string;
		}>;
		readonly removedInteractionRules: ReadonlyArray<{
			readonly ownerItemUid: string;
			readonly ruleNumber: number;
		}>;
		readonly removedSpaceEntries: ReadonlyArray<{
			readonly spaceUid: string;
			readonly title: string;
			readonly count: number;
		}>;
	}

	export interface Props {
		readonly config: GameConfig;
		readonly itemUid: string;
	}

	export interface Result {
		readonly config: GameConfig;
		readonly impact: Impact;
	}
}

const createItemCleanupFn = (): ItemCleanup => ({
	interactionIndexes: new Set(),
	lineIndexes: new Set(),
	productionIndexes: new Set(),
});

/** Removes supported direct uses of one Item; Item references inside Condition Rules always block deletion. */
export const forceDeleteFx = Effect.fn("forceDeleteStudioItemFx")(function* ({
	config,
	itemUid,
}: forceDeleteFx.Props) {
	const blockers = readDeleteBlockersFn({
		config,
		itemUid,
	});
	if (blockers.some(({ forceDeletable }) => !forceDeletable))
		return yield* Effect.fail(
			new ProjectRepositoryError({
				operation: "delete-item",
				message: `Item ${itemUid} has protected references; force delete does not remove RuleSets, Counter references or group selectors. Remove those references or retain another member of its referenced groups before deleting it.`,
			}),
		);
	const itemCleanups = new Map<string, ItemCleanup>();
	for (const blocker of blockers) {
		const [root, second, third, fourth] = blocker.path;
		if (root === "spaces") continue;
		if (root !== "items" || typeof second !== "string" || typeof third !== "string")
			throw new Error(`Unsupported item delete reference path ${blocker.path.join(".")}.`);
		const cleanup = itemCleanups.get(second) ?? createItemCleanupFn();
		itemCleanups.set(second, cleanup);
		match(third)
			.with("interactions", () => {
				if (typeof fourth !== "number")
					throw new Error(
						`Invalid interaction reference path ${blocker.path.join(".")}.`,
					);
				cleanup.interactionIndexes.add(fourth);
			})
			.with("production", () => {
				const index = blocker.path[4];
				if (fourth !== "lines" || typeof index !== "number" || blocker.path[5] !== "line")
					throw new Error(`Invalid Production reference path ${blocker.path.join(".")}.`);
				cleanup.productionIndexes.add(index);
			})
			.with("lines", () => {
				if (typeof fourth !== "number")
					throw new Error(`Invalid line reference path ${blocker.path.join(".")}.`);
				cleanup.lineIndexes.add(fourth);
			})
			.otherwise(() => {
				throw new Error(
					`Unsupported item delete reference path ${blocker.path.join(".")}.`,
				);
			});
	}

	const removedLines: Array<{
		ownerItemUid: string;
		lineUid: string;
		title: string;
	}> = [];
	const removedInteractionRules: Array<{
		ownerItemUid: string;
		ruleNumber: number;
	}> = [];
	const items = new Map<string, unknown>(config.itemById);
	items.delete(itemUid);

	for (const [ownerItemUid, cleanup] of itemCleanups) {
		const owner = config.itemById.get(ownerItemUid);
		if (owner === undefined) continue;
		const candidate: Record<string, unknown> = {
			...owner,
		};
		const interactions = owner.interactions?.filter(
			(_rule, index) => !cleanup.interactionIndexes.has(index),
		);
		if (cleanup.interactionIndexes.size > 0) {
			candidate.interactions = interactions?.length === 0 ? undefined : interactions;
			for (const index of cleanup.interactionIndexes)
				removedInteractionRules.push({
					ownerItemUid,
					ruleNumber: index + 1,
				});
		}
		if (cleanup.lineIndexes.size > 0) {
			const lines = (owner.lines ?? []).filter(
				(_line, index) => !cleanup.lineIndexes.has(index),
			);
			candidate.lines = lines;
			const retained = new Set(lines.map(({ uid }) => uid));
			if (interactions !== undefined && interactions.length > 0)
				// Omit emptied branches so they stay neutral without changing selector priority.
				candidate.interactions = interactions.map((interaction) => {
					const dragged = interaction.dragged?.filter(({ lineUid }) =>
						retained.has(lineUid),
					);
					const receiver = interaction.receiver?.filter(({ lineUid }) =>
						retained.has(lineUid),
					);
					return {
						...interaction,
						dragged: dragged?.length === 0 ? undefined : dragged,
						receiver: receiver?.length === 0 ? undefined : receiver,
					};
				});
			if (owner.reactions !== undefined)
				candidate.reactions = owner.reactions.flatMap((reaction) => {
					const lines = reaction.lines.filter(({ lineUid }) => retained.has(lineUid));
					return lines.length === 0
						? []
						: [
								{
									...reaction,
									lines,
								},
							];
				});
			for (const type of [
				"lifetime",
				"interval",
			] as const)
				if (owner[type] !== undefined)
					candidate[type] = {
						...owner[type],
						lines: owner[type].lines.filter(({ lineUid }) => retained.has(lineUid)),
					};
			for (const index of cleanup.lineIndexes) {
				const line = owner.lines?.[index];
				if (line !== undefined)
					removedLines.push({
						ownerItemUid,
						lineUid: line.uid,
						title: line.title,
					});
			}
		}
		if (owner.production !== undefined && cleanup.productionIndexes.size > 0) {
			candidate.production = {
				...owner.production,
				lines: owner.production.lines.filter(
					(_production, index) => !cleanup.productionIndexes.has(index),
				),
			};
			for (const index of cleanup.productionIndexes) {
				const line = owner.production.lines[index]?.line;
				if (line !== undefined)
					removedLines.push({
						ownerItemUid,
						lineUid: line.uid,
						title: line.title,
					});
			}
		}
		items.set(ownerItemUid, candidate);
	}

	return {
		config: prepareGameConfigFn(
			GameConfigSchema.parse({
				...serializeGameConfigFn(config),
				spaces: config.spaces?.map((space) => ({
					...space,
					board: space.board.filter((cell) => cell.itemUid !== itemUid),
				})),
				items: Object.fromEntries(items),
			}),
		),
		impact: {
			removedSpaceEntries: (config.spaces ?? []).flatMap((space) => {
				const count = space.board.filter((cell) => cell.itemUid === itemUid).length;
				return count === 0
					? []
					: [
							{
								spaceUid: space.uid,
								title: space.title,
								count,
							},
						];
			}),
			removedLines,
			removedInteractionRules,
		},
	};
});
