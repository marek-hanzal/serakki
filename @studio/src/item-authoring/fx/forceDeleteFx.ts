import { formatDiagnosticPathFn } from "~studio/game-config-diagnostic/fn/formatDiagnosticPathFn";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { serializeGameConfigFn } from "~/game-config/fn/serializeGameConfigFn";
import { match, P } from "ts-pattern";
import type { InteractionParticipant } from "~studio/item-apply-receive/type/InteractionParticipant";
import { Effect } from "effect";
import type { GameConfig } from "~/game-config/type/GameConfig";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { readDeleteBlockersFn } from "~studio/item-authoring/fn/readDeleteBlockersFn";
import { ProjectRepositoryError } from "~studio/project-authoring/error/ProjectRepositoryError";

export namespace forceDeleteFx {
	export interface Props {
		readonly config: GameConfig;
		readonly itemUid: number;
	}
}

interface Cleanup {
	readonly rules: Set<number>;
	readonly branches: Map<number, Set<InteractionParticipant>>;
	readonly lines: Set<number>;
	readonly intervals: Set<number>;
}

const OwnerPattern = P.select("owner", P.union(P.number, P.string));

/**
 * Deletes one Item together with the structures that reference it: Board entries, Apply/Receive
 * rules it selects, participant plans, Production Lines and Intervals that use it. Condition Rules,
 * group selectors, Move targets and every other reference are protected and reject the deletion.
 * `impact` describes each removal for confirmation.
 */
export const forceDeleteFx = Effect.fn("forceDeleteStudioItemFx")(function* ({
	config,
	itemUid,
}: forceDeleteFx.Props) {
	const cleanups = new Map<number, Cleanup>();
	const cleanupForFn = (owner: string | number) => {
		const cleanup = cleanups.get(Number(owner)) ?? {
			rules: new Set<number>(),
			branches: new Map<number, Set<InteractionParticipant>>(),
			lines: new Set<number>(),
			intervals: new Set<number>(),
		};
		cleanups.set(Number(owner), cleanup);
		return cleanup;
	};
	const protectedPaths = readDeleteBlockersFn({
		config,
		itemUid,
	}).flatMap(({ path }) => {
		const removable = match(path)
			.with(
				[
					...P.array(),
					"target",
					"itemUid",
				],
				[
					...P.array(),
					"groupUid",
				],
				() => false,
			)
			.with(
				[
					"spaces",
					P.number,
					"board",
					...P.array(),
				],
				() => true,
			)
			.with(
				[
					"items",
					OwnerPattern,
					"interactions",
					P.select("rule", P.number),
					"selector",
					...P.array(),
				],
				({ owner, rule }) => {
					cleanupForFn(owner).rules.add(rule);
					return true;
				},
			)
			.with(
				[
					"items",
					OwnerPattern,
					"interactions",
					P.select("rule", P.number),
					P.select("branch", P.union("dragged", "receiver")),
					...P.array(),
				],
				({ owner, rule, branch }) => {
					const { branches } = cleanupForFn(owner);
					branches.set(rule, (branches.get(rule) ?? new Set()).add(branch));
					return true;
				},
			)
			.with(
				[
					"items",
					OwnerPattern,
					"production",
					"lines",
					P.select("line", P.number),
					...P.array(),
				],
				({ owner, line }) => {
					cleanupForFn(owner).lines.add(line);
					return true;
				},
			)
			.with(
				[
					"items",
					OwnerPattern,
					"interval",
					P.select("interval", P.number),
					...P.array(),
				],
				({ owner, interval }) => {
					cleanupForFn(owner).intervals.add(interval);
					return true;
				},
			)
			.otherwise(() => false);
		return removable
			? []
			: [
					formatDiagnosticPathFn(path),
				];
	});
	if (protectedPaths.length > 0)
		return yield* Effect.fail(
			new ProjectRepositoryError({
				operation: "delete-item",
				message: `Item ${itemUid} has references force delete does not remove: ${protectedPaths.join(", ")}. Remove those references, or retain another member of a referenced group, before deleting it.`,
			}),
		);

	const impact: string[] = [];
	for (const space of config.spaces ?? []) {
		const count = space.board.filter((cell) => cell.itemUid === itemUid).length;
		if (count > 0) impact.push(`Remove ${count} entries · Space ${space.title}`);
	}
	const items = new Map<number, unknown>(config.itemById);
	items.delete(itemUid);
	for (const [ownerUid, cleanup] of cleanups) {
		const owner = config.itemById.get(ownerUid);
		if (owner === undefined) continue;
		const name = owner.title || ownerUid;
		// Removing one rule or participant plan preserves the priority of surviving rules.
		const interactions = owner.interactions?.flatMap((interaction, index) => {
			if (cleanup.rules.has(index)) {
				impact.push(`Remove interaction rule ${index + 1} from ${name}`);
				return [];
			}
			const retained = {
				...interaction,
			};
			for (const branch of cleanup.branches.get(index) ?? []) {
				delete retained[branch];
				impact.push(
					`Remove ${branch === "dragged" ? "Dragged" : "Target"} Outcomes from interaction rule ${index + 1} on ${name}`,
				);
			}
			return [
				retained,
			];
		});
		const lines = owner.production?.lines.filter((line, index) => {
			if (!cleanup.lines.has(index)) return true;
			impact.push(`Remove Line “${line.title}” and its uses from ${name}`);
			return false;
		});
		const intervals = owner.interval?.filter((_, index) => {
			if (!cleanup.intervals.has(index)) return true;
			impact.push(`Remove Interval ${index + 1} from ${name}`);
			return false;
		});
		items.set(ownerUid, {
			...owner,
			interactions: interactions?.length ? interactions : undefined,
			production:
				owner.production === undefined
					? undefined
					: {
							...owner.production,
							lines,
						},
			interval: intervals?.length ? intervals : undefined,
		});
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
		impact,
	};
});
