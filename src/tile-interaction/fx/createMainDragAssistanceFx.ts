import { Effect } from "effect";
import type { GameEngine } from "~/playable-game/type/GameEngine";
import type { PixiTileActor } from "~/tile-rendering/type/PixiTileActor";
import { MainActorStore } from "~/tile-rendering/service/MainActorStore";
import { ActorAnimator } from "~/tile-rendering/service/ActorAnimator";
import { dragAssistanceDimAlpha } from "~/tile-rendering/constant/dragAssistanceDimAlpha";

/** Owns only drag assistance alpha; lifecycle fades and drop feedback multiply independently. */
export const createMainDragAssistanceFx = Effect.fn("createMainDragAssistanceFx")(function* ({
	game,
	readInteractionIdFn,
}: {
	readonly game: GameEngine;
	readonly readInteractionIdFn: () => number | null;
}) {
	const actors = yield* MainActorStore;
	const animator = yield* ActorAnimator;
	const targetAlphaByActor = new WeakMap<PixiTileActor, number>();
	const readHintFx = Effect.sync((): ReadonlySet<string> | null => {
		const interactionId = readInteractionIdFn();
		const interaction = game.getViewFn().view.interaction;
		return interactionId !== null &&
			interaction?.interactionId === interactionId &&
			interaction.state === "active" &&
			interaction.assistance.enabled
			? new Set([
					interaction.sourceItemId,
					...interaction.assistance.candidateItemIds,
				])
			: null;
	});
	const applyFx = (actor: PixiTileActor, hint: ReadonlySet<string> | null, animated: boolean) =>
		Effect.gen(function* () {
			if (actor.container.destroyed) return;
			const alpha = hint === null || hint.has(actor.item.id) ? 1 : dragAssistanceDimAlpha;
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
