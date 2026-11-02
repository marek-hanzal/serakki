import { Effect } from "effect";
import { useCallback } from "react";

import type { ItemDetailControl } from "~/item-detail-frame/type/ItemDetailControl";
import { useRetainedItemDetailProjection } from "~/item-detail-frame/ui/useRetainedItemDetailProjection";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import type { ItemLineUse } from "~/item-definition/type/ItemLineUse";
import type { LineSchema } from "~/production-line/schema/LineSchema";
import type { TimeSchema } from "~/game-value/schema/TimeSchema";
import { useGameEngine } from "~/game-presentation/ui/useGameEngine";
import { useGameViewSelector } from "~/game-presentation/ui/useGameViewSelector";
import type { GameWorkerClient } from "~/game-worker/type/GameWorkerClient";
import type { GameViewSchema } from "~/game-view/schema/GameViewSchema";
import { resolveArtworkMaterialFx } from "~/artwork-material/fx/resolveArtworkMaterialFx";
import type { ArtworkMaterial } from "~/artwork-material/type/ArtworkMaterial";

export namespace useItemDetailSceneController {
	export interface DetachedJob extends GameViewSchema.DetachedJob {
		readonly line: LineSchema.Type;
	}
	export type ReactionCandidate = GameViewSchema.Reaction["candidates"][number] & {
		readonly line: LineSchema.Type & {
			readonly lineUid: string;
			readonly weight: number;
		};
		readonly enableTitle: string;
		readonly disableTitle: string;
	};
	export type Reaction = Omit<GameViewSchema.Reaction, "candidates"> & {
		readonly title: string;
		readonly conditionTitle: string;
		readonly candidates: readonly ReactionCandidate[];
	};
	export interface Props {
		readonly target: ItemDetailControl.Target;
	}
	export interface Detail extends Pick<ItemSchema.Type, "description" | "ui"> {
		readonly projection: GameViewSchema.Detail;
		readonly artworkMaterial: ArtworkMaterial;
		readonly reactions: readonly Reaction[];
		readonly counters: readonly (GameViewSchema.Detail["counters"][number] & {
			readonly title: string;
		})[];
		readonly itemUid: string;
		readonly lines: readonly Extract<
			ItemLineUse,
			{
				type: "production";
			}
		>[];
		readonly detachedJobs: readonly DetachedJob[];
		readonly canMake: boolean;
		readonly disabledLineUids: readonly string[];
		readonly lineRuntimeMs: Readonly<Record<string, TimeSchema.Type | undefined>>;
		readonly lineBlockingHints: Readonly<Record<string, GameViewSchema.RuleHint | undefined>>;
		readonly materialVisualAvailableLineUids: readonly string[];
		readonly queueReadyLineUids: readonly string[];
		readonly playReadyLineUids: readonly string[];
		readonly defaultLine?: ItemLineUse;
		readonly defaultLineDisabled: boolean;
		readonly defaultLineBlockingHint?: GameViewSchema.RuleHint;
		readonly defaultLinePlayReady: boolean;
		readonly title: string;
		readonly lifetime?: GameViewSchema.Detail["lifetime"];
		readonly interval?: GameViewSchema.Detail["interval"];
		readonly activeJob?: GameViewSchema.Detail["activeJob"];
	}
	export interface Output {
		readonly detail?: Detail;
		readonly stale: boolean;
	}
}

/** Joins immutable authored text with opaque execution identities supplied by the Worker. */
const readLineFx = (
	item: ItemSchema.Type,
	projected: GameViewSchema.DetailLine,
): Effect.Effect<
	Extract<
		ItemLineUse,
		{
			type: "production";
		}
	>
> =>
	Effect.sync(() => {
		const line = item.lines.find(({ uid }) => uid === projected.lineUid);
		const production = item.production?.lines.find(
			({ uid }) => uid === projected.productionUid,
		);
		if (line === undefined || production === undefined)
			throw new Error("Detail projection references an unavailable Production definition.");
		return {
			...line,
			...production,
			uid: projected.executionUid,
			lineUid: projected.lineUid,
			sourceUid: production.uid,
			type: "production",
			trigger: "manual",
		};
	});

/** Gameplay facts are already settled; the host adds only static text and media capabilities. */
export const useItemDetailSceneController = ({
	target,
}: useItemDetailSceneController.Props): useItemDetailSceneController.Output => {
	const game = useGameEngine();
	const selectorFn = useCallback(
		(frame: GameWorkerClient.View) =>
			frame.view.detail?.watchId === target.watchId ? frame.view.detail : undefined,
		[
			target.watchId,
		],
	);
	const current = useGameViewSelector(game, selectorFn);
	const retained = useRetainedItemDetailProjection({
		available: current !== undefined,
		targetKey: String(target.watchId),
		value: current,
	});
	const projection = retained.value;
	if (
		projection === undefined ||
		projection.target.kind === "unavailable" ||
		projection.materialUid === null
	)
		return {
			stale: true,
		};
	const item = game.config.itemById.get(projection.target.itemUid);
	if (item === undefined)
		throw new Error("Detail projection references an unavailable Item definition.");
	const defaultLine = projection.defaultLine;
	return {
		stale: projection.target.kind === "removed",
		detail: {
			projection,
			artworkMaterial: Effect.runSync(
				resolveArtworkMaterialFx({
					materialUid: projection.materialUid,
					config: game.config,
					getResourceUrlFn: game.getResourceUrlFn,
				}),
			),
			itemUid: item.uid,
			ui: item.ui,
			title: item.title,
			description: item.description,
			counters: projection.counters.map((counter) => ({
				...counter,
				title: item.counters?.find(({ uid }) => uid === counter.uid)?.title ?? counter.uid,
			})),
			lines: projection.lines.map((line) => Effect.runSync(readLineFx(item, line))),
			detachedJobs: projection.detachedJobs.map((job) => {
				const line = item.lines.find(({ uid }) => uid === job.lineUid);
				if (line === undefined)
					throw new Error("Detail job references an unavailable Line definition.");
				return {
					...job,
					line,
				};
			}),
			reactions: projection.reactions.map((reaction) => {
				const authored = item.reactions?.find(({ uid }) => uid === reaction.uid);
				if (authored === undefined)
					throw new Error(
						"Detail projection references an unavailable Reaction definition.",
					);
				return {
					...reaction,
					title: authored.title,
					conditionTitle:
						item.conditions.find(({ uid }) => uid === authored.conditionUid)?.title ??
						authored.conditionUid,
					candidates: reaction.candidates.map((candidate) => {
						const line = item.lines.find(({ uid }) => uid === candidate.lineUid);
						const reference = authored.lines.find(
							({ lineUid }) => lineUid === candidate.lineUid,
						);
						if (line === undefined || reference === undefined)
							throw new Error(
								"Detail Reaction references an unavailable Line definition.",
							);
						return {
							...candidate,
							line: {
								...line,
								uid: candidate.executionUid,
								lineUid: line.uid,
								weight: reference.weight,
							},
							enableTitle:
								item.conditions.find(({ uid }) => uid === line.enable)?.title ??
								line.enable,
							disableTitle:
								item.conditions.find(({ uid }) => uid === line.disable)?.title ??
								line.disable,
						};
					}),
				};
			}),
			canMake: projection.canMake,
			disabledLineUids: projection.lines
				.filter((line) => !line.enabled)
				.map((line) => line.executionUid),
			lineRuntimeMs: Object.fromEntries(
				projection.lines.map((line) => [
					line.executionUid,
					line.runtimeMs ?? undefined,
				]),
			),
			lineBlockingHints: Object.fromEntries(
				projection.lines.map((line) => [
					line.executionUid,
					line.blockingHint,
				]),
			),
			materialVisualAvailableLineUids: projection.lines
				.filter((line) => line.materialVisualAvailable)
				.map((line) => line.executionUid),
			queueReadyLineUids: projection.lines
				.filter((line) => line.queueReady)
				.map((line) => line.executionUid),
			playReadyLineUids: projection.lines
				.filter((line) => line.playReady)
				.map((line) => line.executionUid),
			defaultLine:
				defaultLine === null ? undefined : Effect.runSync(readLineFx(item, defaultLine)),
			defaultLineDisabled: defaultLine === null || !defaultLine.enabled,
			defaultLineBlockingHint: defaultLine?.blockingHint,
			defaultLinePlayReady: defaultLine?.playReady ?? false,
			lifetime: projection.lifetime,
			interval: projection.interval,
			activeJob: projection.activeJob,
		},
	};
};
