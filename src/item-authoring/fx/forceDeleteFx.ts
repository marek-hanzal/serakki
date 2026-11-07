import { formatDiagnosticPathFn } from "~/game-config-diagnostic/fn/formatDiagnosticPathFn";
import type { ReactionSchema } from "~/reaction/schema/ReactionSchema";
import type { WeightedLinesSchema } from "~/production-line/schema/WeightedLinesSchema";
import { readTimerLinesFn } from "~/item-schedule/fn/readTimerLinesFn";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { serializeGameConfigFn } from "~/game-config/fn/serializeGameConfigFn";
import { match, P } from "ts-pattern";
import type { InteractionSchema } from "~/item-apply-receive/schema/InteractionSchema";
import { Effect } from "effect";

import type { GameConfig } from "~/game-config/type/GameConfig";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { readDeleteBlockersFn } from "~/item-authoring/fn/readDeleteBlockersFn";
import { ProjectRepositoryError } from "~/project-authoring/error/ProjectRepositoryError";

interface ItemCleanup {
	readonly interactionIndexes: Set<number>;
	readonly interactionLines: Map<
		number,
		{
			dragged: Set<number | "outcome">;
			receiver: Set<number | "outcome">;
		}
	>;
	readonly reactionActions: Map<number, Set<number>>;
	readonly productionIndexes: Set<number>;
	readonly timerIndexes: Record<"interval" | "lifetime", Set<number>>;
	clearIntervalOutputs: boolean;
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
		readonly removedInteractionBranches: ReadonlyArray<{
			readonly ownerItemUid: string;
			readonly ruleNumber: number;
			readonly branch: InteractionSchema.Participant;
		}>;
		readonly removedReactions: ReadonlyArray<{
			readonly ownerItemUid: string;
			readonly reactionUid: string;
			readonly title: string;
		}>;
		readonly clearedIntervalOutputs: readonly string[];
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
	interactionLines: new Map(),
	reactionActions: new Map(),
	productionIndexes: new Set(),
	clearIntervalOutputs: false,
	timerIndexes: {
		interval: new Set(),
		lifetime: new Set(),
	},
});

/** Prunes exact candidates without changing the priority of surviving rules. */
const pruneInteractionsFn = (
	interactions: readonly InteractionSchema.Type[],
	cleanup: Pick<ItemCleanup, "interactionIndexes" | "interactionLines">,
) => {
	const removedLines: WeightedLinesSchema.Candidate[] = [];
	const removedRuleNumbers: number[] = [];
	const removedBranches: {
		ruleNumber: number;
		branch: InteractionSchema.Participant;
	}[] = [];
	const pruneBranchFn = (
		action: InteractionSchema.Branch | undefined,
		removals: ReadonlySet<number | "outcome">,
		ruleNumber: number,
		branch: InteractionSchema.Participant,
	) => {
		if (removals.size === 0 || action === undefined) return action;
		if (!Array.isArray(action)) {
			if (!removals.has("outcome")) return action;
			removedBranches.push({
				ruleNumber,
				branch,
			});
			return undefined;
		}
		const retained = action.filter((line, index) => {
			if (!removals.has(index)) return true;
			removedLines.push(line);
			return false;
		});
		return retained.length === 0 ? undefined : retained;
	};
	const retained = interactions.flatMap((interaction, index) => {
		if (cleanup.interactionIndexes.has(index)) {
			removedRuleNumbers.push(index + 1);
			return [];
		}
		const removals = cleanup.interactionLines.get(index);
		return [
			removals === undefined
				? interaction
				: {
						...interaction,
						dragged: pruneBranchFn(
							interaction.dragged,
							removals.dragged,
							index + 1,
							"dragged",
						),
						receiver: pruneBranchFn(
							interaction.receiver,
							removals.receiver,
							index + 1,
							"receiver",
						),
					},
		];
	});
	return {
		interactions: retained.length === 0 ? undefined : retained,
		removedLines,
		removedRuleNumbers,
		removedBranches,
	};
};

/** A direct action or an exhausted weighted pool removes its owning Reaction. */
const pruneReactionsFn = (
	ownerItemUid: string,
	reactions: readonly ReactionSchema.Type[],
	actions: ItemCleanup["reactionActions"],
) => {
	const removedLines: Array<forceDeleteFx.Impact["removedLines"][number]> = [];
	const removedReactions: Array<forceDeleteFx.Impact["removedReactions"][number]> = [];
	const retained = reactions.flatMap((reaction, index) => {
		const indexes = actions.get(index);
		if (indexes === undefined)
			return [
				reaction,
			];
		if (reaction.type === "sequence") {
			removedReactions.push({
				ownerItemUid,
				reactionUid: reaction.uid,
				title: reaction.title,
			});
			return [];
		}
		const lines = reaction.lines.filter((line, candidateIndex) => {
			if (!indexes.has(candidateIndex)) return true;
			removedLines.push({
				ownerItemUid,
				lineUid: line.uid,
				title: line.title,
			});
			return false;
		});
		return lines.length === 0
			? []
			: [
					{
						...reaction,
						lines,
					},
				];
	});
	return {
		reactions: retained,
		removedLines,
		removedReactions,
	};
};

/** Removes supported direct uses of one Item; Item references inside Condition Rules always block deletion. */
// biome-ignore lint/complexity/noExcessiveCognitiveComplexity: The guards handle independent reference types. Keeping each Item cleanup beside its impact entry ties the delete preview to the same replacement config.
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
	const itemCleanups = new Map<string, ItemCleanup>();
	const cleanupForFn = (owner: string) => {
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
					P.select("owner", P.string),
					"interactions",
					P.select("rule", P.number),
					"selector",
					...P.array(),
				],
				({ owner, rule }) => cleanupForFn(owner).interactionIndexes.add(rule),
			)
			.with(
				[
					"items",
					P.select("owner", P.string),
					"interactions",
					P.select("rule", P.number),
					P.select("branch", P.union("dragged", "receiver")),
					P.select("entry", P.union(P.number, "outcome")),
					...P.array(),
				],
				({ owner, rule, branch, entry }) => {
					const cleanup = cleanupForFn(owner);
					const removals = cleanup.interactionLines.get(rule) ?? {
						dragged: new Set<number | "outcome">(),
						receiver: new Set<number | "outcome">(),
					};
					removals[branch].add(entry);
					cleanup.interactionLines.set(rule, removals);
				},
			)
			.with(
				[
					"items",
					P.select("owner", P.string),
					"production",
					"lines",
					P.select("index", P.number),
					...P.array(),
				],
				({ owner, index }) => cleanupForFn(owner).productionIndexes.add(index),
			)
			.with(
				[
					"items",
					P.select("owner", P.string),
					"reactions",
					P.select("reaction", P.number),
					P.union("lines", "outcome"),
					P.select("index", P.number),
					...P.array(),
				],
				({ owner, reaction, index }) => {
					const { reactionActions } = cleanupForFn(owner);
					const removals = reactionActions.get(reaction) ?? new Set<number>();
					removals.add(index);
					reactionActions.set(reaction, removals);
				},
			)
			.with(
				[
					"items",
					P.select("owner", P.string),
					P.select("kind", P.union("interval", "lifetime")),
					"lines",
					P.select("index", P.number),
					...P.array(),
				],
				({ owner, kind, index }) => cleanupForFn(owner).timerIndexes[kind].add(index),
			)
			.with(
				[
					"items",
					P.select(P.string),
					"interval",
					P.union("roll", "sets"),
					P.number,
					...P.array(),
				],
				(owner) => {
					cleanupForFn(owner).clearIntervalOutputs = true;
				},
			)
			.otherwise(() => {
				throw new Error(
					`Unsupported item delete reference path ${formatDiagnosticPathFn(path)}.`,
				);
			});

	const removedLines: Array<{
		ownerItemUid: string;
		lineUid: string;
		title: string;
	}> = [];
	const removedInteractionRules: Array<{
		ownerItemUid: string;
		ruleNumber: number;
	}> = [];
	const removedInteractionBranches: Array<
		forceDeleteFx.Impact["removedInteractionBranches"][number]
	> = [];
	const removedReactions: Array<forceDeleteFx.Impact["removedReactions"][number]> = [];
	const clearedIntervalOutputs: string[] = [];
	const items = new Map<string, unknown>(config.itemById);
	items.delete(itemUid);

	for (const [ownerItemUid, cleanup] of itemCleanups) {
		const owner = config.itemById.get(ownerItemUid);
		if (owner === undefined) continue;
		const candidate: Record<string, unknown> = {
			...owner,
		};
		if (cleanup.interactionIndexes.size > 0 || cleanup.interactionLines.size > 0) {
			const pruned = pruneInteractionsFn(owner.interactions ?? [], cleanup);
			candidate.interactions = pruned.interactions;
			for (const { uid: lineUid, title } of pruned.removedLines)
				removedLines.push({
					ownerItemUid,
					lineUid,
					title,
				});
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
		if (cleanup.reactionActions.size > 0 && owner.reactions !== undefined) {
			const pruned = pruneReactionsFn(ownerItemUid, owner.reactions, cleanup.reactionActions);
			candidate.reactions = pruned.reactions;
			removedLines.push(...pruned.removedLines);
			removedReactions.push(...pruned.removedReactions);
		}
		if (owner.production !== undefined && cleanup.productionIndexes.size > 0) {
			const { defaultLineUid, ...production } = owner.production;
			const lines = production.lines.filter(
				(_production, index) => !cleanup.productionIndexes.has(index),
			);
			candidate.production = {
				...production,
				lines,
				...(lines.some(({ uid }) => uid === defaultLineUid)
					? {
							defaultLineUid,
						}
					: {}),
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
		if (owner.interval?.type !== undefined && cleanup.clearIntervalOutputs) {
			candidate.interval = {
				intervalMs: owner.interval.intervalMs,
				lines: [],
			};
			clearedIntervalOutputs.push(ownerItemUid);
		}
		for (const kind of [
			"interval",
			"lifetime",
		] as const) {
			const timer = owner[kind];
			const candidates = readTimerLinesFn(owner, kind);
			const indexes = cleanup.timerIndexes[kind];
			if (timer === undefined || candidates === undefined || indexes.size === 0) continue;
			const lines = candidates.filter((line, index) => {
				if (!indexes.has(index)) return true;
				removedLines.push({
					ownerItemUid,
					lineUid: line.uid,
					title: line.title,
				});
				return false;
			});
			candidate[kind] = {
				...timer,
				lines,
			};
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
			removedInteractionBranches,
			removedReactions,
			clearedIntervalOutputs,
		},
	};
});
