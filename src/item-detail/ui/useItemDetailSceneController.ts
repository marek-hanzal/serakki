import type { ProductionLineSchema } from "~/production/schema/ProductionLineSchema";
import { Effect } from "effect";
import { useCallback } from "react";
import { isMatching } from "ts-pattern";

import type { ItemDetailControl } from "~/item-detail-frame/type/ItemDetailControl";
import { useRetainedItemDetailProjection } from "~/item-detail-frame/ui/useRetainedItemDetailProjection";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { useGameEngine } from "~/game-presentation/ui/useGameEngine";
import { useGameViewSelector } from "~/game-presentation/ui/useGameViewSelector";
import type { GameWorkerClient } from "~/game-worker/type/GameWorkerClient";
import type { GameViewSchema } from "~/game-view/schema/GameViewSchema";
import { resolveArtworkMaterialFx } from "~/artwork-material/fx/resolveArtworkMaterialFx";
import type { ArtworkMaterial } from "~/artwork-material/type/ArtworkMaterial";
import type { IdSchema } from "~/game-value/schema/IdSchema";

export namespace useItemDetailSceneController {
	export interface Props {
		readonly target: ItemDetailControl.Target;
	}
	export interface Detail extends Pick<ItemSchema.Type, "description" | "ui"> {
		readonly projection: GameViewSchema.Detail;
		readonly artworkMaterial: ArtworkMaterial;
		readonly counters: readonly (GameViewSchema.Detail["counters"][number] & {
			readonly title: string;
		})[];
		readonly itemUid: IdSchema.Type;
		readonly lines: readonly ProductionLineSchema.Type[];
		readonly canMake: boolean;
		readonly disabledLineUids: readonly IdSchema.Type[];
		readonly lineBlockingHints: Readonly<
			Record<IdSchema.Type, GameViewSchema.RuleHint | undefined>
		>;
		readonly materialVisualAvailableLineUids: readonly IdSchema.Type[];
		readonly playReadyLineUids: readonly IdSchema.Type[];
		readonly actionLine?: ProductionLineSchema.Type;
		readonly actionLineDisabled: boolean;
		readonly actionLineBlockingHint?: GameViewSchema.RuleHint;
		readonly actionLinePlayReady: boolean;
		readonly title: string;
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
): Effect.Effect<ProductionLineSchema.Type> =>
	Effect.sync(() => {
		const production = item.production?.lines.find(
			({ uid }) => uid === projected.productionUid,
		);
		if (production === undefined)
			throw new Error("Detail projection references an unavailable Production definition.");
		return production;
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
		isMatching(
			{
				kind: "unavailable",
			},
			projection.target,
		) ||
		projection.materialUid === null
	)
		return {
			stale: true,
		};
	const item = game.config.itemById.get(projection.target.itemUid);
	if (item === undefined)
		throw new Error("Detail projection references an unavailable Item definition.");
	const actionLine = projection.actionLine;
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
				title:
					game.config.counters.find(({ uid }) => uid === counter.uid)?.title ??
					String(counter.uid),
			})),
			lines: projection.lines.map((line) => Effect.runSync(readLineFx(item, line))),
			canMake: projection.canMake,
			disabledLineUids: projection.lines
				.filter((line) => !line.enabled)
				.map((line) => line.productionUid),
			lineBlockingHints: Object.fromEntries(
				projection.lines.map((line) => [
					line.productionUid,
					line.blockingHint,
				]),
			),
			materialVisualAvailableLineUids: projection.lines
				.filter((line) => line.materialVisualAvailable)
				.map((line) => line.productionUid),
			playReadyLineUids: projection.lines
				.filter((line) => line.playReady)
				.map((line) => line.productionUid),
			actionLine:
				actionLine === null ? undefined : Effect.runSync(readLineFx(item, actionLine)),
			actionLineDisabled: actionLine === null || !actionLine.enabled,
			actionLineBlockingHint: actionLine?.blockingHint,
			actionLinePlayReady: actionLine?.playReady ?? false,
			activeJob: projection.activeJob,
		},
	};
};
