import { Effect } from "effect";
import type { GameEngine } from "~/playable-game/type/GameEngine";
import type { TileActorItem } from "~/tile-presentation/type/TileActorItem";
import type { PixiTileActor } from "~/tile-rendering/type/PixiTileActor";
import { MainActorStore } from "~/tile-rendering/service/MainActorStore";
import { ActorAnimator } from "~/tile-rendering/service/ActorAnimator";
import { dragAssistanceDimAlpha } from "~/tile-rendering/constant/dragAssistanceDimAlpha";
import { selectItemsFn } from "~/item-definition/fn/selectItemsFn";
import { matchesItemSelectorFn } from "~/item-definition/fn/matchesItemSelectorFn";

interface Hint {
	readonly sourceId: string;
	readonly sourceItemUid: string;
	readonly targets: ReadonlySet<string>;
}

/** Owns only drag assistance alpha; lifecycle fades and drop feedback multiply independently. */
export const createMainDragAssistanceFx = Effect.fn("createMainDragAssistanceFx")(function* ({
	game,
	readDraggedItemFn,
}: {
	readonly game: GameEngine;
	readonly readDraggedItemFn: () => TileActorItem | null;
}) {
	const actors = yield* MainActorStore;
	const animator = yield* ActorAnimator;
	const targetAlphaByActor = new WeakMap<PixiTileActor, number>();
	const readHintFx = Effect.sync((): Hint | null => {
		const source = readDraggedItemFn();
		if (source === null || game.getSnapshotFn().simpleMode !== true) return null;
		const targets = new Set<string>();
		const definitions = [
			...game.config.itemById.values(),
		];
		for (const rule of game.config.itemById.get(source.itemUid)?.interactions ?? []) {
			if (rule.on === "receive") continue;
			for (const target of selectItemsFn({
				items: definitions,
				selector: rule.selector,
			}))
				targets.add(target.uid);
		}
		return {
			sourceId: source.id,
			sourceItemUid: source.itemUid,
			targets,
		};
	});
	const applyFx = (actor: PixiTileActor, hint: Hint | null, animated: boolean) =>
		Effect.gen(function* () {
			if (actor.container.destroyed) return;
			const item = actors.canonicalItems.get(actor.item.id) ?? actor.item;
			const source = hint === null ? undefined : game.config.itemById.get(hint.sourceItemUid);
			const receives =
				source !== undefined &&
				game.config.itemById.get(item.itemUid)?.interactions?.some(
					(rule) =>
						rule.on === "receive" &&
						matchesItemSelectorFn({
							item: source,
							selector: rule.selector,
						}),
				);
			const alpha =
				hint === null ||
				hint.sourceId === item.id ||
				hint.targets.has(item.itemUid) ||
				receives
					? 1
					: dragAssistanceDimAlpha;
			// Canonical refreshes must not restart a transition already headed to this target.
			if (targetAlphaByActor.get(actor) === alpha) return;
			if (!animated || actor.lifecycleLayer.alpha === alpha) {
				yield* animator.setFx({
					actor,
					channel: "assistance-opacity",
					alpha,
				});
			} else {
				yield* animator.animateFx({
					actor,
					channel: "assistance-opacity",
					durationMs: 180,
					toAlpha: alpha,
					onCancelFn: () => targetAlphaByActor.delete(actor),
				});
			}
			// Superseding an animation cancels its old target before the new one is admitted.
			targetAlphaByActor.set(actor, alpha);
		});
	return {
		refreshFx: Effect.gen(function* () {
			const hint = yield* readHintFx;
			for (const actor of actors.actors.values()) yield* applyFx(actor, hint, true);
			for (const actor of actors.exitingActors) yield* applyFx(actor, hint, true);
		}),
		/** Reconciliation calls this before publishing a newborn actor to either scene layer. */
		prepareActorFx: (actor: PixiTileActor) =>
			Effect.gen(function* () {
				yield* applyFx(actor, yield* readHintFx, false);
			}),
	};
});
