import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { serializeGameConfigFn } from "~/game-config/fn/serializeGameConfigFn";
import { match } from "ts-pattern";
import { Effect } from "effect";

import type { GameConfig } from "~/game-config/type/GameConfig";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { readDeleteBlockersFn } from "~/item-authoring/fn/readDeleteBlockersFn";
import { ProjectRepositoryError } from "~/project-authoring/error/ProjectRepositoryError";

interface ItemCleanup {
	readonly lifetimeRuleIndexes: Set<number>;
	readonly mergeIndexes: Set<number>;
	readonly lineIndexes: Set<number>;
}

export namespace forceDeleteFx {
	export interface Impact {
		readonly removedLifetimeRules: ReadonlyArray<{
			readonly ownerItemUid: string;
			readonly ruleNumber: number;
		}>;
		readonly removedLines: ReadonlyArray<{
			readonly ownerItemUid: string;
			readonly lineUid: string;
			readonly title: string;
		}>;
		readonly removedMergeRules: ReadonlyArray<{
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
	lifetimeRuleIndexes: new Set(),
	mergeIndexes: new Set(),
	lineIndexes: new Set(),
});

/** Removes supported direct uses of one Item; named RuleSet references always block deletion. */
export const forceDeleteFx = Effect.fn("forceDeleteStudioItemFx")(function* ({
	config,
	itemUid,
}: forceDeleteFx.Props) {
	const blockers = readDeleteBlockersFn({
		config,
		itemUid,
	});
	if (blockers.some(({ path }) => path[0] === "ruleSets"))
		return yield* Effect.fail(
			new ProjectRepositoryError({
				operation: "delete-item",
				message: `Item ${itemUid} is referenced by RuleSets. Remove those references before deleting it; force delete does not remove RuleSets.`,
			}),
		);
	const itemCleanups = new Map<string, ItemCleanup>();
	for (const blocker of blockers) {
		const [root, second, third, fourth, fifth] = blocker.path;
		if (root === "spaces") continue;
		if (root !== "items" || typeof second !== "string" || typeof third !== "string")
			throw new Error(`Unsupported item delete reference path ${blocker.path.join(".")}.`);
		const cleanup = itemCleanups.get(second) ?? createItemCleanupFn();
		itemCleanups.set(second, cleanup);
		match(third)
			.with("lifetime", () => {
				if (fourth === "rules" && typeof fifth === "number")
					cleanup.lifetimeRuleIndexes.add(fifth);
				else throw new Error(`Invalid timer reference path ${blocker.path.join(".")}.`);
			})
			.with("merge", () => {
				if (typeof fourth !== "number")
					throw new Error(`Invalid merge reference path ${blocker.path.join(".")}.`);
				cleanup.mergeIndexes.add(fourth);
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

	const removedLifetimeRules: Array<{
		ownerItemUid: string;
		ruleNumber: number;
	}> = [];
	const removedLines: Array<{
		ownerItemUid: string;
		lineUid: string;
		title: string;
	}> = [];
	const removedMergeRules: Array<{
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
		if (owner.lifetime !== undefined && cleanup.lifetimeRuleIndexes.size > 0)
			candidate.lifetime = {
				...owner.lifetime,
				rules: owner.lifetime.rules.filter(
					(_rule, index) => !cleanup.lifetimeRuleIndexes.has(index),
				),
			};
		for (const index of cleanup.lifetimeRuleIndexes)
			removedLifetimeRules.push({
				ownerItemUid,
				ruleNumber: index + 1,
			});

		if (cleanup.mergeIndexes.size > 0) {
			const merge = (owner.merge ?? []).filter(
				(_rule, index) => !cleanup.mergeIndexes.has(index),
			);
			candidate.merge = merge.length === 0 ? undefined : merge;
			for (const index of cleanup.mergeIndexes)
				removedMergeRules.push({
					ownerItemUid,
					ruleNumber: index + 1,
				});
		}
		if (cleanup.lineIndexes.size > 0 && "lines" in owner) {
			const lines = (owner.lines ?? []).filter(
				(_line, index) => !cleanup.lineIndexes.has(index),
			);
			candidate.lines = lines.length === 0 ? undefined : lines;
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
			removedLifetimeRules,
			removedLines,
			removedMergeRules,
		},
	};
});
