import { Effect } from "effect";
import type { GameEngine } from "~/playable-game/type/GameEngine";
import type { TileActorItem } from "~/tile-presentation/type/TileActorItem";
import type { PixiTileActor } from "~/tile-rendering/type/PixiTileActor";
import { MainActorStore } from "~/tile-rendering/service/MainActorStore";
import { DemandFrameLoop } from "~/tile-rendering/service/DemandFrameLoop";

interface Hint {
	readonly sourceId: string;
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
	const frames = yield* DemandFrameLoop;
	const readHintFx = Effect.sync((): Hint | null => {
		const source = readDraggedItemFn();
		if (source === null || game.getSnapshotFn().simpleMode !== true) return null;
		const targets = new Set<string>();
		for (const rule of game.config.itemById.get(source.itemUid)?.merge ?? []) {
			if (rule.action !== "space") targets.add(rule.target.itemUid);
		}
		return {
			sourceId: source.id,
			targets,
		};
	});
	const applyFx = (actor: PixiTileActor, hint: Hint | null) =>
		Effect.gen(function* () {
			if (actor.container.destroyed) return;
			const item = actors.canonicalItems.get(actor.item.id) ?? actor.item;
			const alpha =
				hint === null || hint.sourceId === item.id || hint.targets.has(item.itemUid)
					? 1
					: 0.5;
			if (actor.lifecycleLayer.alpha === alpha) return;
			actor.lifecycleLayer.alpha = alpha;
			yield* frames.invalidateFx;
		});
	return {
		refreshFx: Effect.gen(function* () {
			const hint = yield* readHintFx;
			for (const actor of actors.actors.values()) yield* applyFx(actor, hint);
			for (const actor of actors.exitingActors) yield* applyFx(actor, hint);
		}),
		/** Reconciliation calls this before publishing a newborn actor to either scene layer. */
		prepareActorFx: (actor: PixiTileActor) =>
			Effect.gen(function* () {
				yield* applyFx(actor, yield* readHintFx);
			}),
	};
});
