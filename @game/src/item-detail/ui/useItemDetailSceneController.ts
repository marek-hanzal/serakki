import type { ProductionLineSchema } from "~/production/schema/ProductionLineSchema";
import { useCallback, useLayoutEffect, useRef } from "react";
import { isMatching } from "ts-pattern";

import type { ItemDetailControl } from "~/item-detail-frame/type/ItemDetailControl";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { useGameEngine } from "~/game-presentation/ui/useGameEngine";
import { useGameSelector } from "~/game-presentation/ui/useGameSelector";
import type { GameWorkerClient } from "~/game-worker/type/GameWorkerClient";
import type { GameViewSchema } from "~/game-view/schema/GameViewSchema";
import type { IdSchema } from "~/game-value/schema/IdSchema";

export namespace useItemDetailSceneController {
	export interface Props {
		readonly target: ItemDetailControl.Target;
	}
	export interface Detail extends Pick<ItemSchema.Type, "description" | "ui"> {
		readonly projection: GameViewSchema.Detail;
		/** Projected Material face of the live Item. */
		readonly materialUid: IdSchema.Type;
		readonly counters: readonly (GameViewSchema.Detail["counters"][number] & {
			readonly title: string;
		})[];
		readonly itemUid: IdSchema.Type;
		readonly lines: readonly ProductionLineSchema.Type[];
		readonly canMake: boolean;
		readonly title: string;
		readonly activeJob?: GameViewSchema.Detail["activeJob"];
	}
	export interface Output {
		readonly detail?: Detail;
		readonly stale: boolean;
	}
}

/**
 * Retains the last authoritative projection only to make actor disappearance
 * visually intelligible during Detail teardown. Retained values are never
 * permission to issue gameplay commands or pretend the runtime item still exists.
 */
const useRetainedProjection = (watchId: number, current: GameViewSchema.Detail | undefined) => {
	const retained = useRef<
		| {
				readonly watchId: number;
				readonly projection: GameViewSchema.Detail;
		  }
		| undefined
	>(undefined);
	useLayoutEffect(() => {
		if (current === undefined) return;
		retained.current = {
			watchId,
			projection: current,
		};
	}, [
		current,
		watchId,
	]);
	if (current !== undefined) return current;
	return retained.current?.watchId === watchId ? retained.current.projection : undefined;
};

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
	const current = useGameSelector(game.subscribeViewFn, game.getViewFn, selectorFn);
	const projection = useRetainedProjection(target.watchId, current);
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
	// Joins immutable authored text with opaque execution identities supplied by the Worker.
	const readLineFn = (projected: GameViewSchema.DetailLine): ProductionLineSchema.Type => {
		const production = item.production?.lines.find(
			({ uid }) => uid === projected.productionUid,
		);
		if (production === undefined)
			throw new Error("Detail projection references an unavailable Production definition.");
		return production;
	};
	return {
		stale: projection.target.kind === "removed",
		detail: {
			projection,
			materialUid: projection.materialUid,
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
			lines: projection.lines.map(readLineFn),
			canMake: projection.canMake,
			activeJob: projection.activeJob,
		},
	};
};
