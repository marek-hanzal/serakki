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
import type { TileActor } from "~/tile-rendering/type/TileActor";
import { ActorAnimator } from "~/tile-rendering/service/ActorAnimator";
import { settleDraggedActorFx } from "~/tile-interaction/fx/settleDraggedActorFx";
import { isSameTileActorLocationFn } from "~/tile-rendering/fn/isSameTileActorLocationFn";
import type { MainInteractionSurface } from "~/tile-interaction/type/MainInteractionSurface";
import { match, P } from "ts-pattern";

interface Props {
	readonly cursorGrab: CursorGrabMotion;
	readonly dropPresentation: DropPresentation;
	readonly game: Pick<GameEngine, "reportCriticalFailureFn" | "requestFn">;
	readonly onSettledDropFn: (actor: TileActor, swap?: boolean) => void;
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

	const settleActorFn = (actor: TileActor, onCompleteFn: () => void) => {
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
		isSwapPendingFx: (actor) =>
			dropPresentation.readSwapFx(actor).pipe(Effect.map((swap) => swap !== undefined)),
		submitFx: Effect.fn("DropSubmission.submitFx")(
			({ actor, commandTarget, interactionId, onReturnSettledFn, sourceItem, swapTarget }) =>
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
					const generation = runSyncFn(
						dropPresentation.beginFx(
							sourceItem.id,
							swapTarget === undefined
								? undefined
								: {
										actor: swapTarget,
										origin: swapTarget.item.location,
										destination: sourceItem.location,
									},
						),
					);

					const settleSwapTargetFn = (
						swap: DropPresentation.Swap | undefined,
						result?: DropItemResult,
					) => {
						if (swap === undefined) return;
						const target = swap.actor;
						if (actorStore.actors.get(target.item.id) !== target) return;
						const current = actorStore.canonicalItems.get(target.item.id);
						if (current === undefined) return;
						const swapped = match(result)
							.with(
								{
									kind: DropItemResultKind.Swap,
									source: {
										itemId: sourceItem.id,
									},
									target: {
										itemId: target.item.id,
										previousLocation: P.select("previousLocation"),
										location: P.select("location"),
									},
								},
								({ location, previousLocation }) =>
									isSameTileActorLocationFn(previousLocation, swap.origin) &&
									isSameTileActorLocationFn(location, swap.destination) &&
									isSameTileActorLocationFn(location, current.location),
							)
							.otherwise(() => false);
						onSettledDropFn(target, swapped);
					};

					const finalizeResultFn = (result: DropItemResult) => {
						if (closed) return;
						try {
							if (result.kind === DropItemResultKind.Reject) onRejectedDropFn?.();
							if (closed) return;
							const swap = runSyncFn(dropPresentation.settleFx(generation));
							const retainedSource =
								actorStore.actors.get(sourceItem.id) === actor ? actor : null;
							if (retainedSource !== null) {
								retainedSource.dragging = false;
								retainedSource.container.renderOrder = 0;
							}
							settleSwapTargetFn(swap, result);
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
							settleSwapTargetFn(runSyncFn(dropPresentation.settleFx(generation)));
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
