import type { DragMovementHold } from "~/tile-interaction/fx/createDragMovementHoldFx";
import { Cause, Effect, Exit, Option } from "effect";
import { readExactCauseFailureFn } from "~/application-diagnostics/fn/readExactCauseFailureFn";
import { GameSessionNotRunningError } from "~/game-session/error/GameSessionNotRunningError";
import { dropItemFx } from "~/item-interaction/fx/dropItemFx";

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
	readonly game: Pick<GameEngine, "reportCriticalFailureFn" | "runFx">;
	readonly onSettledDropFn: () => void;
	readonly onRejectedDropFn?: () => void;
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
			if (Option.isSome(failure) && failure.value instanceof GameSessionNotRunningError)
				return;
			game.reportCriticalFailureFn("game-runtime", cause);
		});
	const runDropFx = (command: DropItemCommand) =>
		Effect.suspend(() =>
			// Waiting for a hold has not admitted the Game command yet.
			closed ? Effect.succeed(null) : game.runFx(dropItemFx(command)),
		).pipe(Effect.tapCause(reportRuntimeFailureFx));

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
						if (movementHold !== undefined)
							void runPromiseFn(
								movementHold.releaseFx.pipe(
									Effect.catchCause(reportRuntimeFailureFx),
								),
							);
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

					const finalizeResultFn = (result: DropItemResult) => {
						if (closed) return;
						try {
							if (result.kind === DropItemResultKind.Reject) onRejectedDropFn?.();
							if (closed) return;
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

					const retireFailedDropFn = () => {
						if (closed) return;
						try {
							runSyncFn(dropPresentation.settleFx(drop.generation));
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

					const submissionFx =
						movementHold === undefined
							? runDropFx(drop.command)
							: Effect.gen(function* () {
									const hold = yield* movementHold.readyFx;
									if (hold === null)
										return {
											kind: DropItemResultKind.Reject,
											reason: "stale-source",
											itemId: sourceItem.id,
										} satisfies DropItemResult;
									return yield* runDropFx({
										...drop.command,
										movementHoldId: hold.holdId,
									});
								}).pipe(
									// Accepted work settles independently of the scene. Report its Cause before
									// releasing the hold or touching presentation, which can fail separately.
									Effect.ensuring(
										movementHold.releaseFx.pipe(
											Effect.tapCause(reportRuntimeFailureFx),
										),
									),
								);
					void runPromiseFn(submissionFx.pipe(Effect.exit)).then((exit) => {
						if (Exit.isFailure(exit)) retireFailedDropFn();
						else if (exit.value !== null) finalizeResultFn(exit.value);
					});
				}),
		),
		closeFx: Effect.sync(() => {
			if (closed) return;
			closed = true;
		}),
	} satisfies DropSubmission;
});
