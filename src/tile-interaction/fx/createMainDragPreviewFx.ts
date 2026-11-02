import { Effect } from "effect";
import { match } from "ts-pattern";

import { DropItemResultKind } from "~/item-interaction/constant/DropItemResultKind";
import type { MainInteractionSurface } from "~/tile-interaction/type/MainInteractionSurface";
import { ActorAnimator } from "~/tile-rendering/service/ActorAnimator";
import type { GameEngine } from "~/playable-game/type/GameEngine";
import type { GameViewSchema } from "~/game-view/schema/GameViewSchema";
import type { TileActorItem } from "~/tile-presentation/type/TileActorItem";
import { isSameTileActorLocationFn } from "~/tile-rendering/fn/isSameTileActorLocationFn";
import { readActorCursorFn } from "~/tile-rendering/fn/readActorCursorFn";
import { MainActorStore } from "~/tile-rendering/service/MainActorStore";
import type { PixiTileActor } from "~/tile-rendering/type/PixiTileActor";

export namespace createMainDragPreviewFx {
	export interface State {
		readonly actor: PixiTileActor;
		readonly sourceItem: TileActorItem;
		previewKind: GameViewSchema.InteractionPreview["kind"] | null;
		interactionId: number | null;
		targetRevision: number;
		target: NonNullable<MainInteractionSurface.TargetFacts["target"]> | null;
		targetKey: string;
		targetItem: TileActorItem | null;
	}

	export interface Output {
		readonly clearTargetFx: Effect.Effect<void, never, never>;
		readonly detachTargetFx: (actor: PixiTileActor) => Effect.Effect<void, never, never>;
		readonly previewTargetFx: (props: {
			readonly drag: State;
			readonly targetFacts: MainInteractionSurface.TargetFacts;
		}) => Effect.Effect<TileActorItem | null, never, never>;
		readonly readCurrentSourceFx: (
			drag: State,
		) => Effect.Effect<TileActorItem | null, never, never>;
	}
}

interface Props {
	readonly game: GameEngine;
	readonly surface: MainInteractionSurface;
}

/** Keeps pixel feedback local and accepts semantics only for the current item interaction target. */
export const createMainDragPreviewFx = Effect.fn("createMainDragPreviewFx")(function* ({
	game,
	surface,
}: Props) {
	const actorStore = yield* MainActorStore;
	const animator = yield* ActorAnimator;
	let previewTarget: PixiTileActor | null = null;
	let previewFactor = 1;

	const setTargetFx = Effect.fn("MainDragPreview.setTargetFx")(function* (
		target: PixiTileActor | null,
		factor = 1,
	) {
		if (previewTarget === target && previewFactor === factor) return;
		const previous = previewTarget;
		previewTarget = target;
		previewFactor = factor;
		if (previous !== target && previous !== null && !previous.container.destroyed) {
			yield* animator.animateFx({
				actor: previous,
				channel: "drop-target",
				curve: {
					kind: "spring",
					bounce: 0,
				},
				durationMs: 260,
				toFactor: 1,
			});
		}
		if (target !== null) {
			yield* animator.animateFx({
				actor: target,
				channel: "drop-target",
				curve: {
					kind: "spring",
					bounce: 0,
				},
				durationMs: 260,
				toFactor: factor,
			});
		}
	});
	const projectTargetFx = Effect.fn("MainDragPreview.projectTargetFx")(function* (
		drag: createMainDragPreviewFx.State,
	) {
		const factor = match(drag.previewKind)
			.with(DropItemResultKind.Interaction, () => 1.08)
			.with(
				null,
				DropItemResultKind.Ignored,
				DropItemResultKind.Move,
				DropItemResultKind.Reject,
				DropItemResultKind.Swap,
				() => 1,
			)
			.exhaustive();
		const actor =
			factor !== 1 && drag.targetItem !== null
				? (actorStore.actors.get(drag.targetItem.id) ?? null)
				: null;
		yield* setTargetFx(
			actor !== null && actor !== drag.actor && !actor.container.destroyed ? actor : null,
			factor,
		);
	});

	const readCurrentSourceFx = Effect.fn("MainDragPreview.readCurrentSourceFx")(function* (
		drag: createMainDragPreviewFx.State,
	) {
		if (
			drag.actor.container.destroyed ||
			actorStore.actors.get(drag.sourceItem.id) !== drag.actor
		) {
			return null;
		}
		const view = game.getViewFn().view.interaction;
		if (view?.interactionId === drag.interactionId && view.state === "invalidated") return null;
		const canonical = actorStore.canonicalItems.get(drag.sourceItem.id);
		if (
			canonical === undefined ||
			!isSameTileActorLocationFn(canonical.location, drag.sourceItem.location)
		) {
			return null;
		}
		return canonical;
	});

	const previewTargetFx = Effect.fn("MainDragPreview.previewTargetFx")(function* ({
		drag,
		targetFacts,
	}: {
		readonly drag: createMainDragPreviewFx.State;
		readonly targetFacts: MainInteractionSurface.TargetFacts;
	}) {
		const sourceItem = yield* readCurrentSourceFx(drag);
		if (sourceItem === null) {
			drag.target = targetFacts.target;
			drag.targetKey = targetFacts.stableKey;
			drag.targetItem = null;
			drag.previewKind = null;
			yield* setTargetFx(null);
			yield* surface.renderDropFeedbackFx(null, null);
			return null;
		}
		const semanticKey = JSON.stringify(targetFacts.commandTarget);
		if (drag.interactionId !== null && drag.targetKey !== semanticKey) {
			drag.targetRevision += 1;
			game.setInteractionTargetFn({
				interactionId: drag.interactionId,
				targetRevision: drag.targetRevision,
				target: targetFacts.commandTarget,
			});
		}
		drag.target = targetFacts.target;
		drag.targetKey = semanticKey;
		drag.targetItem = targetFacts.occupant;
		const view = game.getViewFn().view.interaction;
		const kind =
			view?.state === "active" &&
			view.interactionId === drag.interactionId &&
			view.targetRevision === drag.targetRevision
				? (view.preview?.kind ?? null)
				: null;
		drag.previewKind = kind;
		drag.actor.container.cursor = readActorCursorFn({
			hasDropTarget: targetFacts.target !== null,
			phase: "dragging",
			item: sourceItem,
		});
		yield* projectTargetFx(drag);
		yield* surface.renderDropFeedbackFx(targetFacts.target, kind);
		return sourceItem;
	});

	return {
		clearTargetFx: setTargetFx(null),
		detachTargetFx: Effect.fn("MainDragPreview.detachTargetFx")(function* (
			actor: PixiTileActor,
		) {
			if (previewTarget === actor) previewTarget = null;
			// A departing actor must not retain a partial hover response when its animations stop.
			yield* animator.setFx({
				actor,
				channel: "drop-target",
				factor: 1,
			});
		}),
		previewTargetFx,
		readCurrentSourceFx,
	} satisfies createMainDragPreviewFx.Output;
});
