import type { DropSubmission } from "~/tile-interaction/type/DropSubmission";
import { DropItemResultKind } from "~/item-interaction/constant/DropItemResultKind";
import type { CursorGrabMotion } from "~/tile-interaction/type/CursorGrabMotion";
import type { DropPresentation } from "~/tile-interaction/type/DropPresentation";
import { Cause, Effect, Exit, Option } from "effect";
import { readExactCauseFailureFn } from "~/application-diagnostics/fn/readExactCauseFailureFn";
import { requestGameWorkerFx } from "~/game-worker/fx/requestGameWorkerFx";

import type { GameEngine } from "~/playable-game/type/GameEngine";
import type { GameWorkerProtocolSchema } from "~/game-worker/schema/GameWorkerProtocolSchema";
import type { DropItemResult } from "~/item-interaction/type/DropItemResult";
import { MainActorStore } from "~/tile-rendering/service/MainActorStore";
import type { PixiTileActor } from "~/tile-rendering/type/PixiTileActor";
import { readActorCursorFn } from "~/tile-rendering/fn/readActorCursorFn";
import { ActorAnimator } from "~/tile-rendering/service/ActorAnimator";
import { settleDraggedActorFx } from "~/tile-interaction/fx/settleDraggedActorFx";
import { isSameTileActorLocationFn } from "~/tile-rendering/fn/isSameTileActorLocationFn";
import type { MainInteractionSurface } from "~/tile-interaction/type/MainInteractionSurface";
import { match, P } from "ts-pattern";

interface Props {
	readonly cursorGrab: CursorGrabMotion;
	readonly dropPresentation: DropPresentation;
	readonly game: Pick<GameEngine, "reportCriticalFailureFn" | "requestFn">;
	readonly onSettledDropFn: (actor: PixiTileActor) => void;
	readonly onRejectedDropFn?: () => void;
	readonly surface: MainInteractionSurface;
}

/**
 * Owns each independent drop from frozen release facts through command settlement.
 *
 * Presentation generations keep late or concurrent commands isolated. Actor identity plus its
 * lifecycle generation make optimistic removal rollback safe when reconciliation replaces or
 * supersedes the released actor. This owner never caches gameplay state.
 */
export const createDropSubmissionFx = Effect.fn("createDropSubmissionFx")(function* ({
	cursorGrab,
	dropPresentation,
	game,
	onSettledDropFn,
	onRejectedDropFn,
	surface,
}: Props) {
	const actorStore = yield* MainActorStore;
	const animator = yield* ActorAnimator;
	const context = yield* Effect.context();
	const runSyncFn = Effect.runSyncWith(context);
	const runPromiseFn = Effect.runPromiseWith(context);
	let closed = false;

	const reportRuntimeFailureFx = (cause: Cause.Cause<unknown>) =>
		Effect.sync(() => {
			if (Cause.hasInterruptsOnly(cause)) return;
			const failure = readExactCauseFailureFn(cause);
			if (Option.isSome(failure)) return;
			game.reportCriticalFailureFn("game-runtime", cause);
		});
	const runDropFx = (
		interactionId: number,
		target: GameWorkerProtocolSchema.InteractionDestination,
	) =>
		requestGameWorkerFx({
			game,
			request: {
				op: "interaction.execute",
				payload: {
					kind: "active",
					interactionId,
					target,
				},
			},
		}).pipe(Effect.tapCause(reportRuntimeFailureFx));

	const settleActorFn = (actor: PixiTileActor, onCompleteFn: () => void) => {
		runSyncFn(
			settleDraggedActorFx({
				actor,
				animator,
				onCompleteFn,
				surface,
			}),
		);
	};

	return {
		isPendingActorFx: dropPresentation.isPendingActorFx,
		submitFx: Effect.fn("DropSubmission.submitFx")(
			({ actor, commandTarget, interactionId, onReturnSettledFn, sourceItem }) =>
				Effect.sync(() => {
					if (closed) {
						void game
							.requestFn({
								op: "interaction.cancel",
								payload: {
									interactionId,
								},
							})
							.catch(() => undefined);
						return;
					}
					runSyncFn(cursorGrab.finishFx(actor));
					runSyncFn(surface.renderDropFeedbackFx(null, null));
					actor.container.cursor = readActorCursorFn({
						phase: "pending",
						item: sourceItem,
					});
					const generation = runSyncFn(dropPresentation.beginFx(sourceItem.id));

					const finalizeResultFn = (result: DropItemResult) => {
						if (closed) return;
						try {
							if (result.kind === DropItemResultKind.Reject) onRejectedDropFn?.();
							if (closed) return;
							runSyncFn(dropPresentation.settleFx(generation));
							const retainedSource =
								actorStore.actors.get(sourceItem.id) === actor ? actor : null;
							if (retainedSource !== null) {
								retainedSource.dragging = false;
								retainedSource.container.zIndex = 0;
								retainedSource.container.cursor = readActorCursorFn({
									phase: "idle",
									item: retainedSource.item,
								});
							}
							const returnsToSource = match(result)
								.with(
									{
										kind: P.union(
											DropItemResultKind.Reject,
											DropItemResultKind.Ignored,
										),
									},
									() => true,
								)
								.with(
									{
										kind: DropItemResultKind.Interaction,
										source: {
											current: {
												location: P.select(),
											},
										},
									},
									(location) =>
										isSameTileActorLocationFn(location, sourceItem.location),
								)
								.otherwise(() => false);
							if (!returnsToSource) {
								onSettledDropFn(actor);
								return;
							}
							if (
								retainedSource !== null &&
								actorStore.canonicalItems.has(sourceItem.id)
							) {
								settleActorFn(retainedSource, onReturnSettledFn);
							} else {
								onReturnSettledFn();
							}
							onSettledDropFn(actor);
						} catch (cause) {
							game.reportCriticalFailureFn("game-presentation", cause);
						}
					};

					const retireFailedDropFn = () => {
						if (closed) return;
						try {
							runSyncFn(dropPresentation.settleFx(generation));
							const retainedSource =
								actorStore.actors.get(sourceItem.id) === actor ? actor : null;
							if (retainedSource !== null) {
								retainedSource.dragging = false;
								settleActorFn(retainedSource, onReturnSettledFn);
							} else {
								onReturnSettledFn();
							}
						} catch (cause) {
							game.reportCriticalFailureFn("game-presentation", cause);
						}
					};

					const submissionFx = runDropFx(interactionId, commandTarget);
					void runPromiseFn(submissionFx.pipe(Effect.exit)).then((exit) => {
						if (Exit.isFailure(exit)) retireFailedDropFn();
						else finalizeResultFn(exit.value);
					});
				}),
		),
		closeFx: Effect.sync(() => {
			if (closed) return;
			closed = true;
		}),
	} satisfies DropSubmission;
});
