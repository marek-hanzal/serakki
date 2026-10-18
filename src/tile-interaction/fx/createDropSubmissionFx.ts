import type { DragMovementHold } from "~/tile-interaction/fx/createDragMovementHoldFx";
import { Effect } from "effect";

import type { GameEngine } from "~/playable-game/type/GameEngine";
import type { DropItemCommand } from "~/item-interaction/type/DropItemCommand";
import type { DropItemResult } from "~/item-interaction/type/DropItemResult";
import { DropItemResultKind } from "~/item-interaction/type/DropItemResult";
import { MainActorStore } from "~/tile-rendering/service/MainActorStore";
import type { PixiTileActor } from "~/tile-rendering/type/PixiTileActor";
import type { TileActorItem } from "~/tile-presentation/type/TileActorItem";
import { readActorCursorFn } from "~/tile-rendering/fn/readActorCursorFn";
import { ActorAnimator } from "~/tile-rendering/service/ActorAnimator";
import { settleDraggedActorFx } from "~/tile-interaction/fx/settleDraggedActorFx";
import { isSameTileActorLocationFn } from "~/tile-rendering/fn/isSameTileActorLocationFn";
import type { CursorGrabMotion } from "~/tile-interaction/fx/createCursorGrabMotionFx";
import type { DropPresentation } from "~/tile-interaction/fx/createDropPresentationFx";
import type { MainInteractionSurface } from "~/tile-interaction/type/MainInteractionSurface";

export interface DropSubmission {
	readonly isPendingActorFx: (actorId: string) => Effect.Effect<boolean, never, never>;
	readonly submitFx: (request: {
		readonly actor: PixiTileActor;
		readonly movementHold?: DragMovementHold;
		readonly commandTarget: DropItemCommand["target"];
		readonly onReturnSettledFn: () => void;
		readonly sourceItem: TileActorItem;
	}) => Effect.Effect<void, never, never>;
	readonly closeFx: Effect.Effect<void, never, never>;
}

interface Props {
	readonly cursorGrab: CursorGrabMotion;
	readonly dropPresentation: DropPresentation;
	readonly game: Pick<GameEngine, "reportCriticalFailureFn">;
	readonly onSettledDropFn: () => void;
	readonly onRejectedDropFn?: () => void;
	readonly onDropFn: (command: DropItemCommand) => PromiseLike<DropItemResult>;
	readonly surface: MainInteractionSurface;
}

const beginDropFx = Effect.fn("createDropSubmissionFx.beginDropFx")(function* ({
	commandTarget,
	dropPresentation,
	sourceItem,
}: {
	readonly commandTarget: DropItemCommand["target"];
	readonly dropPresentation: DropPresentation;
	readonly sourceItem: TileActorItem;
}) {
	const source = {
		sourceItemId: sourceItem.id,
		sourceLocation: sourceItem.location,
		sourceRevision: sourceItem.revision,
	};
	const command = {
		...source,
		target: commandTarget,
	} satisfies DropItemCommand;
	const generation = yield* dropPresentation.beginFx(sourceItem.id);
	return {
		command,
		generation,
	};
});

/**
 * Owns each independent drop from frozen release facts through command settlement.
 *
 * Presentation generations keep late or concurrent Promises isolated. Actor identity plus its
 * lifecycle generation make optimistic removal rollback safe when reconciliation replaces or
 * supersedes the released actor. This owner never caches gameplay state.
 */
export const createDropSubmissionFx = Effect.fn("createDropSubmissionFx")(function* ({
	cursorGrab,
	dropPresentation,
	game,
	onSettledDropFn,
	onDropFn,
	onRejectedDropFn,
	surface,
}: Props) {
	const actorStore = yield* MainActorStore;
	const animator = yield* ActorAnimator;
	const context = yield* Effect.context();
	const runSyncFn = Effect.runSyncWith(context);
	const runPromiseFn = Effect.runPromiseWith(context);
	let closed = false;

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
			({ actor, commandTarget, movementHold, onReturnSettledFn, sourceItem }) =>
				Effect.sync(() => {
					if (closed) {
						if (movementHold !== undefined) void runPromiseFn(movementHold.releaseFx);
						return;
					}
					runSyncFn(cursorGrab.finishFx(actor));
					runSyncFn(surface.renderDropFeedbackFx(null, null));
					actor.container.cursor = readActorCursorFn({
						phase: "pending",
						running: sourceItem.running,
					});
					const drop = runSyncFn(
						beginDropFx({
							commandTarget,
							dropPresentation,
							sourceItem,
						}),
					);
					let finalized = false;

					const finalizeResultFn = (result: DropItemResult) => {
						if (finalized || closed) return;
						try {
							if (result.kind === DropItemResultKind.Reject) onRejectedDropFn?.();
						} catch (cause) {
							game.reportCriticalFailureFn("game-presentation", cause);
							return;
						}
						finalized = true;
						try {
							runSyncFn(dropPresentation.settleFx(drop.generation));
							const retainedSource =
								actorStore.actors.get(sourceItem.id) === actor ? actor : null;
							if (retainedSource !== null) {
								retainedSource.dragging = false;
								retainedSource.container.zIndex = 0;
								retainedSource.container.cursor = readActorCursorFn({
									phase: "idle",
									running: retainedSource.item.running,
								});
							}
							if (
								result.kind !== DropItemResultKind.Reject &&
								result.kind !== DropItemResultKind.Ignored &&
								!(
									result.kind === DropItemResultKind.Merge &&
									result.source.current !== null &&
									isSameTileActorLocationFn(
										result.source.current.location,
										sourceItem.location,
									)
								)
							) {
								onSettledDropFn();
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
							onSettledDropFn();
						} catch (cause) {
							game.reportCriticalFailureFn("game-presentation", cause);
						}
					};

					const failDropFn = (cause: unknown) => {
						if (closed || finalized) return;
						finalized = true;
						runSyncFn(dropPresentation.settleFx(drop.generation));
						const retainedSource =
							actorStore.actors.get(sourceItem.id) === actor ? actor : null;
						if (retainedSource !== null) {
							retainedSource.dragging = false;
							settleActorFn(retainedSource, onReturnSettledFn);
						} else {
							onReturnSettledFn();
						}
						game.reportCriticalFailureFn("game-presentation", cause);
					};

					let submittedDrop: PromiseLike<DropItemResult | null>;
					try {
						if (closed) submittedDrop = Promise.resolve(null);
						else if (movementHold === undefined) submittedDrop = onDropFn(drop.command);
						else
							submittedDrop = runPromiseFn(
								Effect.gen(function* () {
									const hold = yield* movementHold.readyFx;
									if (hold === null)
										return {
											kind: DropItemResultKind.Reject,
											reason: "stale-source",
											itemId: sourceItem.id,
										} satisfies DropItemResult;
									return yield* Effect.promise(() =>
										// Waiting for a hold has not admitted the Game command yet.
										closed
											? Promise.resolve(null)
											: Promise.resolve(
													onDropFn({
														...drop.command,
														movementHoldId: hold.holdId,
													}),
												),
									);
								}).pipe(Effect.ensuring(movementHold.releaseFx)),
							);
					} catch (cause) {
						submittedDrop = Promise.reject(cause);
					}
					void Promise.resolve(submittedDrop)
						.then((result) => {
							if (result !== null) finalizeResultFn(result);
						})
						.catch(failDropFn);
				}),
		),
		closeFx: Effect.sync(() => {
			if (closed) return;
			closed = true;
		}),
	} satisfies DropSubmission;
});
