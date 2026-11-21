// long-file: 296 lines; one force-delete operation: blocker paths become per-owner cleanups, interaction pruning keeps surviving rule priority, and the impact report reads the same cleanup map.
import { formatDiagnosticPathFn } from "~studio/game-config-diagnostic/fn/formatDiagnosticPathFn";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { serializeGameConfigFn } from "~studio/game-config/fn/serializeGameConfigFn";
import { match, P } from "ts-pattern";
import type { InteractionSchema } from "~/item-apply-receive/schema/InteractionSchema";
import type { InteractionParticipant } from "~studio/item-apply-receive/type/InteractionParticipant";
import { Effect } from "effect";

import type { GameConfig } from "~/game-config/type/GameConfig";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { readDeleteBlockersFn } from "~studio/item-authoring/fn/readDeleteBlockersFn";
import { ProjectRepositoryError } from "~studio/project-authoring/error/ProjectRepositoryError";

interface ItemCleanup {
	readonly interactionIndexes: Set<number>;
	readonly interactionBranches: Map<number, Set<InteractionParticipant>>;
	readonly productionIndexes: Set<number>;
	readonly clearIntervalOutputs: Set<number>;
}

export namespace forceDeleteFx {
	export interface Impact {
		readonly removedLines: ReadonlyArray<{
			readonly ownerItemUid: number;
			readonly lineUid: number;
			readonly title: string;
		}>;
		readonly removedInteractionRules: ReadonlyArray<{
			readonly ownerItemUid: number;
			readonly ruleNumber: number;
		}>;
		readonly removedInteractionBranches: ReadonlyArray<{
			readonly ownerItemUid: number;
			readonly ruleNumber: number;
			readonly branch: InteractionParticipant;
		}>;
		readonly clearedIntervalOutputs: readonly number[];
		readonly removedSpaceEntries: ReadonlyArray<{
			readonly spaceUid: number;
			readonly title: string;
			readonly count: number;
		}>;
	}

	export interface Props {
		readonly config: GameConfig;
		readonly itemUid: number;
	}
}

const createItemCleanupFn = (): ItemCleanup => ({
	interactionIndexes: new Set(),
	interactionBranches: new Map(),
	productionIndexes: new Set(),
	clearIntervalOutputs: new Set(),
});

/** Removing one participant plan preserves the priority of surviving rules. */
const pruneInteractionsFn = (
	interactions: readonly InteractionSchema.Type[],
	cleanup: Pick<ItemCleanup, "interactionIndexes" | "interactionBranches">,
) => {
	const removedRuleNumbers: number[] = [];
	const removedBranches: Omit<
		forceDeleteFx.Impact["removedInteractionBranches"][number],
		"ownerItemUid"
	>[] = [];
	const retained = interactions.flatMap((interaction, index) => {
		if (cleanup.interactionIndexes.has(index)) {
			removedRuleNumbers.push(index + 1);
			return [];
		}
		const removals = cleanup.interactionBranches.get(index);
		if (removals === undefined)
			return [
				interaction,
			];
		const retained = {
			...interaction,
		};
		for (const branch of removals) {
			if (retained[branch] === undefined) continue;
			delete retained[branch];
			removedBranches.push({
				ruleNumber: index + 1,
				branch,
			});
		}
		return [
			retained,
		];
	});
	return {
		interactions: retained.length === 0 ? undefined : retained,
		removedRuleNumbers,
		removedBranches,
	};
};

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
				message: `Item ${itemUid} has protected references; force delete does not remove Condition Rules, Counter references or group selectors. Remove those references or retain another member of its referenced groups before deleting it.`,
			}),
		);
	const itemCleanups = new Map<number, ItemCleanup>();
	const cleanupForFn = (owner: number) => {
		const cleanup = itemCleanups.get(owner) ?? createItemCleanupFn();
		itemCleanups.set(owner, cleanup);
		return cleanup;
	};
	for (const { path } of blockers)
		match(path)
			.with(
				[
					"spaces",
					...P.array(),
				],
				() => undefined,
			)
			.with(
				[
					"items",
					P.select("owner", P.union(P.number, P.string)),
					"interactions",
					P.select("rule", P.number),
					"selector",
					...P.array(),
				],
				({ owner, rule }) => cleanupForFn(Number(owner)).interactionIndexes.add(rule),
			)
			.with(
				[
					"items",
					P.select("owner", P.union(P.number, P.string)),
					"interactions",
					P.select("rule", P.number),
					P.select("branch", P.union("dragged", "receiver")),
					P.union("outcome", "roll", "sets"),
					...P.array(),
				],
				({ owner, rule, branch }) => {
					const cleanup = cleanupForFn(Number(owner));
					const removals =
						cleanup.interactionBranches.get(rule) ??
						new Set<InteractionParticipant>();
					removals.add(branch);
					cleanup.interactionBranches.set(rule, removals);
				},
			)
			.with(
				[
					"items",
					P.select("owner", P.union(P.number, P.string)),
					"production",
					"lines",
					P.select("index", P.number),
					...P.array(),
				],
				({ owner, index }) => cleanupForFn(Number(owner)).productionIndexes.add(index),
			)

			.with(
				[
					"items",
					P.select("owner", P.union(P.number, P.string)),
					"interval",
					P.select("timer", P.number),
					P.union("roll", "sets"),
					P.number,
					...P.array(),
				],
				({ owner, timer }) => {
					cleanupForFn(Number(owner)).clearIntervalOutputs.add(timer);
				},
			)
			.otherwise(() => {
				throw new Error(
					`Unsupported item delete reference path ${formatDiagnosticPathFn(path)}.`,
				);
			});

	const removedLines: Array<{
		ownerItemUid: number;
		lineUid: number;
		title: string;
	}> = [];
	const removedInteractionRules: Array<{
		ownerItemUid: number;
		ruleNumber: number;
	}> = [];
	const removedInteractionBranches: Array<
		forceDeleteFx.Impact["removedInteractionBranches"][number]
	> = [];
	const clearedIntervalOutputs: number[] = [];
	const items = new Map<number, unknown>(config.itemById);
	items.delete(itemUid);

	for (const [ownerItemUid, cleanup] of itemCleanups) {
		const owner = config.itemById.get(ownerItemUid);
		if (owner === undefined) continue;
		const candidate: Record<string, unknown> = {
			...owner,
		};
		if (cleanup.interactionIndexes.size > 0 || cleanup.interactionBranches.size > 0) {
			const pruned = pruneInteractionsFn(owner.interactions ?? [], cleanup);
			candidate.interactions = pruned.interactions;
			for (const ruleNumber of pruned.removedRuleNumbers)
				removedInteractionRules.push({
					ownerItemUid,
					ruleNumber,
				});
			for (const branch of pruned.removedBranches)
				removedInteractionBranches.push({
					ownerItemUid,
					...branch,
				});
		}
		if (owner.production !== undefined && cleanup.productionIndexes.size > 0) {
			const production = owner.production;
			const lines = production.lines.filter(
				(_production, index) => !cleanup.productionIndexes.has(index),
			);
			candidate.production = {
				...production,
				lines,
			};
			for (const index of cleanup.productionIndexes) {
				const line = owner.production.lines[index];
				if (line !== undefined)
					removedLines.push({
						ownerItemUid,
						lineUid: line.uid,
						title: line.title,
					});
			}
		}
		const intervals = owner.interval?.filter((_, index) => {
			if (!cleanup.clearIntervalOutputs.has(index)) return true;
			clearedIntervalOutputs.push(ownerItemUid);
			return false;
		});
		candidate.interval = intervals?.length ? intervals : undefined;
		items.set(ownerItemUid, candidate);
	}

	const authored = serializeGameConfigFn(config);
	const parsed = GameConfigSchema.safeParse({
		...authored,
		spaces: authored.spaces.map((space) => ({
			...space,
			board: space.board.filter((cell) => cell.itemUid !== itemUid),
		})),
		items: Object.fromEntries(items),
	});
	if (!parsed.success)
		return yield* Effect.fail(
			new ProjectRepositoryError({
				operation: "delete-item",
				message: `Force cleanup would leave invalid Item configuration. Update the affected Item before deleting: ${parsed.error.message}`,
				cause: parsed.error,
			}),
		);
	return {
		config: prepareGameConfigFn(parsed.data),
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
			removedInteractionBranches,
			clearedIntervalOutputs,
		},
	};
});
