import { Effect } from "effect";
import { isMatching, match, P } from "ts-pattern";

import { DropItemResultKind } from "~/item-interaction/constant/DropItemResultKind";
import type { MainInteractionSurface } from "~/tile-interaction/type/MainInteractionSurface";
import { ActorAnimator } from "~/tile-rendering/service/ActorAnimator";
import type { GameEngine } from "~/playable-game/type/GameEngine";
import type { GameViewSchema } from "~/game-view/schema/GameViewSchema";
import type { TileActorItem } from "~/tile-presentation/type/TileActorItem";
import { isSameTileActorLocationFn } from "~/tile-rendering/fn/isSameTileActorLocationFn";
import { MainActorStore } from "~/tile-rendering/service/MainActorStore";
import type { TileActor } from "~/tile-rendering/type/TileActor";
import type { DropPresentation } from "~/tile-interaction/type/DropPresentation";

type Feedback = "interaction" | "swap";

export namespace createMainDragPreviewFx {
	export interface State {
		readonly actor: TileActor;
		readonly sourceItem: TileActorItem;
		previewKind: GameViewSchema.InteractionPreview["kind"] | null;
		interactionId: number | null;
		targetRevision: number;
		targetKey: string;
		targetItem: TileActorItem | null;
	}

	export interface Output {
		readonly clearTargetFx: Effect.Effect<void, never, never>;
		readonly releaseTargetFx: Effect.Effect<TileActor | undefined, never, never>;
		readonly detachTargetFx: (
			actor: TileActor,
			preservePose?: boolean,
		) => Effect.Effect<void, never, never>;
		readonly previewTargetFx: (
			props: PreviewTargetProps,
		) => Effect.Effect<TileActorItem | null, never, never>;
		readonly readCurrentSourceFx: (
			drag: State,
		) => Effect.Effect<TileActorItem | null, never, never>;
	}
}

interface Props {
	readonly dropPresentation: Pick<DropPresentation, "readSwapFx">;
	readonly game: GameEngine;
	readonly surface: MainInteractionSurface;
}

interface PreviewTargetProps {
	readonly drag: createMainDragPreviewFx.State;
	readonly targetFacts: MainInteractionSurface.TargetFacts;
}

/** Keeps pixel feedback local and accepts semantics only for the current item interaction target. */
export const createMainDragPreviewFx = Effect.fn("createMainDragPreviewFx")(function* ({
	dropPresentation,
	game,
	surface,
}: Props) {
	const actorStore = yield* MainActorStore;
	const animator = yield* ActorAnimator;
	let previewTarget: TileActor | null = null;
	let feedback: Feedback | null = null;

	const animateFeedbackFx = (actor: TileActor, kind: Feedback, active: boolean) =>
		animator.animateFx(
			kind === "swap"
				? {
						actor,
						channel: "swap-lift",
						durationMs: active ? 240 : 300,
						toZ: active ? actor.size * 0.825 : 0,
					}
				: {
						actor,
						channel: "drop-target",
						curve: {
							kind: "spring",
							bounce: 0,
						},
						durationMs: 260,
						toFactor: active ? 1.08 : 1,
					},
		);
	const setTargetFx = Effect.fn("MainDragPreview.setTargetFx")(function* (
		target: TileActor | null,
		kind: Feedback | null = null,
	) {
		if (previewTarget === target && feedback === kind) return;
		if (previewTarget !== null && feedback !== null)
			yield* animateFeedbackFx(previewTarget, feedback, false);
		previewTarget = target;
		feedback = kind;
		if (target !== null && kind !== null) yield* animateFeedbackFx(target, kind, true);
	});
	const projectTargetFx = Effect.fn("MainDragPreview.projectTargetFx")(function* (
		drag: createMainDragPreviewFx.State,
	) {
		const target = match(drag)
			.with(
				{
					previewKind: P.union(DropItemResultKind.Interaction, DropItemResultKind.Swap),
					targetItem: P.nonNullable,
				},
				({ previewKind, targetItem }) => ({
					actor: actorStore.actors.get(targetItem.id),
					kind: previewKind,
				}),
			)
			.otherwise(() => null);
		const actor = target?.actor;
		if (
			// biome-ignore lint/plugin/review-long-condition: Check live target identity before consulting asynchronous Swap ownership.
			target === null ||
			actor === undefined ||
			actor === drag.actor ||
			actor.closed ||
			(yield* dropPresentation.readSwapFx(actor)) !== undefined
		) {
			yield* setTargetFx(null);
		} else {
			yield* setTargetFx(actor, target.kind);
		}
	});

	const readCurrentSourceFx = Effect.fn("MainDragPreview.readCurrentSourceFx")(function* (
		drag: createMainDragPreviewFx.State,
	) {
		if (drag.actor.closed || actorStore.actors.get(drag.sourceItem.id) !== drag.actor) {
			return null;
		}
		const view = game.getViewFn().view.interaction;
		if (
			drag.interactionId !== null &&
			isMatching(
				{
					interactionId: drag.interactionId,
					state: "invalidated",
				},
				view,
			)
		)
			return null;
		const canonical = actorStore.canonicalItems.get(drag.sourceItem.id);
		if (
			canonical === undefined ||
			canonical.itemUid !== drag.sourceItem.itemUid ||
			!isSameTileActorLocationFn(canonical.location, drag.sourceItem.location)
		) {
			return null;
		}
		return canonical;
	});

	const previewTargetFx = Effect.fn("MainDragPreview.previewTargetFx")(function* ({
		drag,
		targetFacts,
	}: PreviewTargetProps) {
		const sourceItem = yield* readCurrentSourceFx(drag);
		if (sourceItem === null) {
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
		drag.targetKey = semanticKey;
		drag.targetItem = targetFacts.occupant;
		const view = game.getViewFn().view.interaction;
		const kind =
			drag.interactionId !== null &&
			isMatching(
				{
					state: "active",
					interactionId: drag.interactionId,
					targetRevision: drag.targetRevision,
				},
				view,
			)
				? (view.preview?.kind ?? null)
				: null;
		drag.previewKind = kind;
		yield* projectTargetFx(drag);
		yield* surface.renderDropFeedbackFx(targetFacts.target, kind);
		return sourceItem;
	});

	return {
		clearTargetFx: setTargetFx(null),
		releaseTargetFx: Effect.fn("MainDragPreview.releaseTargetFx")(function* () {
			if (feedback !== "swap" || previewTarget === null) {
				yield* setTargetFx(null);
				return undefined;
			}
			const target = previewTarget;
			previewTarget = null;
			feedback = null;
			return target;
		})(),
		detachTargetFx: Effect.fn("MainDragPreview.detachTargetFx")(function* (
			actor: TileActor,
			preservePose = false,
		) {
			const lifted = previewTarget === actor && feedback === "swap";
			if (previewTarget === actor) {
				previewTarget = null;
				feedback = null;
			}
			if (preservePose) yield* animator.cancelChannelFx(actor, "swap-lift");
			else if (
				lifted ||
				(yield* animator.isChannelActiveFx(actor, "swap-lift")) ||
				(yield* dropPresentation.readSwapFx(actor)) !== undefined
			)
				yield* animator.setFx({
					actor,
					channel: "swap-lift",
					z: 0,
				});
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
