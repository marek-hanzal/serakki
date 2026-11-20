import { Effect } from "effect";
import type { DiagnosticRecordSchema } from "~/application-diagnostics/schema/DiagnosticRecordSchema";
import { copyRenderedCanvasPngFx } from "~/game-scene/fx/copyRenderedCanvasPngFx";
import type { PresentationRuntime } from "~/game-scene/service/PresentationRuntime";
import type { GameSceneFrame } from "~/game-scene/type/GameSceneFrame";
import type { GameEngine } from "~/playable-game/type/GameEngine";
import type { DropPresentation } from "~/tile-interaction/type/DropPresentation";
import type { ActorAnimator } from "~/tile-rendering/service/ActorAnimator";
import type { MainActorStore } from "~/tile-rendering/service/MainActorStore";
import type { SceneApplication } from "~/tile-rendering/service/SceneApplication";

interface Props {
	readonly application: SceneApplication;
	readonly animator: Pick<ActorAnimator, "isChannelActiveFx">;
	readonly actorStore: MainActorStore;
	readonly dropPresentation: Pick<DropPresentation, "isSettledFx">;
	readonly presentation: Pick<PresentationRuntime, "isSettledFx">;
	readonly transitionSettledFx: Effect.Effect<boolean>;
	readonly lightingSettledFx: Effect.Effect<boolean>;
	readonly game: Pick<GameEngine, "getFatalErrorFn" | "diagnosticSessionId">;
	readonly readAppliedFrameFn: () => GameSceneFrame;
	readonly onDiagnosticFn?: (record: DiagnosticRecordSchema.Type) => void;
}

export namespace createBoardCaptureFx {
	export interface Owner {
		readonly capturePngFx: Effect.Effect<string, Error>;
		readonly waitForSpaceFx: (space: number) => Effect.Effect<void, Error>;
		/** Synchronously retires requests before the parent begins native scene disposal. */
		readonly closeFx: Effect.Effect<void>;
	}
}

/** Owns settled PNG requests while borrowing the one live scene and its applied frame. */
export const createBoardCaptureFx = Effect.fn("createBoardCaptureFx")(function* ({
	application,
	animator,
	actorStore,
	dropPresentation,
	presentation,
	transitionSettledFx,
	lightingSettledFx,
	game,
	readAppliedFrameFn,
	onDiagnosticFn,
}: Props) {
	const context = yield* Effect.context<never>();
	const runSyncFn = Effect.runSyncWith(context);
	const runPromiseFn = Effect.runPromiseWith(context);
	let closed = false;
	const pendingCaptures = new Set<() => void>();

	// Observe the visible frame only; diagnostics never participate in capture settlement.
	const recordDiagnosticFx = Effect.sync(() => {
		if (onDiagnosticFn === undefined) return;
		const frame = readAppliedFrameFn();
		onDiagnosticFn({
			category: [
				"game",
				"presentation",
			],
			event: "board-screenshot-frame",
			level: "info",
			sessionId: game.diagnosticSessionId,
			data: {
				sequence: frame.throughSequence,
				space: frame.board.space,
				expectedItemIds: frame.board.actors.map((item) => item.id),
				actors: Array.from(actorStore.actors.values(), (actor) => ({
					itemId: actor.item.id,
					instanceId: actor.instanceId,
					parent: actor.container.parent?.name ?? null,
					alpha: actor.opacity,
					scaleX: actor.container.scale.x,
					scaleY: actor.container.scale.y,
					visible: actor.container.visible,
					visualAlpha: actor.currentVisual.primary.material.opacity,
					visualX: actor.currentVisual.primary.matrixWorld.elements[12],
					visualY: actor.currentVisual.primary.matrixWorld.elements[13],
					textureState: actor.currentVisual.textureState,
					textureUid: actor.currentVisual.primary.material.map?.uuid ?? null,
				})),
			},
		});
	}).pipe(Effect.catchCause(() => Effect.void));

	const settleFrameFx = (space?: number) =>
		Effect.callback<string, Error>((resumeFn) => {
			if (closed || document.hidden) {
				resumeFn(Effect.fail(new Error("The visible Board canvas is unavailable.")));
				return;
			}
			let settled = false;
			let cancelFrameFn: () => void = () => undefined;
			const retireFn = () => {
				if (settled) return false;
				settled = true;
				pendingCaptures.delete(unavailableFn);
				cancelFrameFn();
				return true;
			};
			const settleFn = (resultFx: Effect.Effect<string, Error>) => {
				if (retireFn()) resumeFn(resultFx);
			};
			const unavailableFn = () =>
				settleFn(Effect.fail(new Error("The visible Board canvas is unavailable.")));
			const failFn = (cause: unknown) =>
				settleFn(
					Effect.fail(
						new Error("The Board canvas could not be captured.", {
							cause,
						}),
					),
				);
			pendingCaptures.add(unavailableFn);
			// biome-ignore lint/complexity/noExcessiveCognitiveComplexity: One after-render request revalidates independent artwork, pose and frame readiness before copying pixels, with shared one-shot settlement and retirement.
			const captureAfterRenderFn = () => {
				if (settled) return;
				if (closed || document.hidden) {
					unavailableFn();
					return;
				}
				try {
					const fatalError = game.getFatalErrorFn();
					if (fatalError !== null)
						throw new Error("The Board scene failed before capture.", {
							cause: fatalError,
						});
					let actorsSettled = true;
					for (const actor of actorStore.actors.values()) {
						const visual = actor.pendingVisual ?? actor.currentVisual;
						if (visual.textureState === "failed" || visual.textureState === "destroyed")
							throw new Error("The Board artwork is unavailable.");
						if (
							// biome-ignore lint/plugin/review-long-condition: Capture needs a ready adopted visual and waits for pose animation except when drag owns the pose.
							actor.pendingVisual !== null ||
							visual.textureState !== "ready" ||
							visual.advancedMapsPending ||
							(!actor.dragging &&
								runSyncFn(animator.isChannelActiveFx(actor, "pose")))
						)
							actorsSettled = false;
					}
					if (
						// biome-ignore lint/plugin/review-long-condition: Each independent presentation owner must settle before copying this rendered frame.
						(space !== undefined && readAppliedFrameFn().board.space !== space) ||
						!actorsSettled ||
						!runSyncFn(dropPresentation.isSettledFx) ||
						!runSyncFn(presentation.isSettledFx) ||
						!runSyncFn(transitionSettledFx) ||
						!runSyncFn(lightingSettledFx)
					) {
						cancelFrameFn = runSyncFn(
							application.frames.scheduleAfterRenderFx(captureAfterRenderFn),
						);
						return;
					}
					if (space !== undefined) {
						settleFn(Effect.succeed(String(space)));
						return;
					}
					const { width, height } = application.screen;
					runSyncFn(recordDiagnosticFx);
					void runPromiseFn(
						copyRenderedCanvasPngFx({
							canvas: application.canvas,
							width,
							height,
						}),
					).then((dataUrl) => settleFn(Effect.succeed(dataUrl)), failFn);
				} catch (cause) {
					failFn(cause);
				}
			};
			cancelFrameFn = runSyncFn(
				application.frames.scheduleAfterRenderFx(captureAfterRenderFn),
			);
			runSyncFn(application.frames.invalidateFx);
			return Effect.sync(() => {
				retireFn();
			});
		});
	return {
		capturePngFx: settleFrameFx(),
		waitForSpaceFx: (space) => settleFrameFx(space).pipe(Effect.asVoid),
		closeFx: Effect.sync(() => {
			if (closed) return;
			closed = true;
			for (const retireCaptureFn of pendingCaptures) retireCaptureFn();
		}),
	} satisfies createBoardCaptureFx.Owner;
});
