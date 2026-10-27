import { Cause, Deferred, Effect, Exit } from "effect";
import { useLayoutEffect, useRef } from "react";

import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import type { GameEngine } from "~/playable-game/type/GameEngine";
import { useGameMenuControl } from "~/game-menu/ui/useGameMenuControl";
import { usePixiGameRuntime } from "~/game-scene/ui/usePixiGameRuntime";
import { useItemDetailControl } from "~/item-detail-frame/ui/useItemDetailControl";

interface BoardRuntime {
	readonly cancelInteractionFx: Effect.Effect<void>;
	readonly setInteractionBlockedFx: (blocked: boolean) => Effect.Effect<void>;
	readonly closeFx: Effect.Effect<void>;
}

/** Owns canvas acquisition, overlay blocking and teardown for both routed board surfaces. */
export const useBoardRuntime = <Runtime extends BoardRuntime>({
	createRuntimeFx,
	game,
	onRuntimeReadyFn,
}: {
	readonly createRuntimeFx: (host: HTMLElement) => Effect.Effect<Runtime, unknown>;
	readonly game: GameEngine;
	readonly onRuntimeReadyFn?: (runtime: Runtime) => () => void;
}) => {
	const { isInteractionBlockedFn: isMenuBlockedFn, subscribeFn: subscribeMenuFn } =
		useGameMenuControl();
	const { readPhaseFn: readDetailPhaseFn, subscribeFn: subscribeDetailFn } =
		useItemDetailControl();
	const { interaction } = usePixiGameRuntime();
	const hostRef = useRef<HTMLDivElement>(null);
	useLayoutEffect(() => {
		const host = hostRef.current;
		if (host === null) return;
		const controller = new AbortController();
		// Acquisition rollback may retire the scene before its React surface unmounts.
		let released = false;
		let unsubscribeMenuFn: () => void = () => undefined;
		let unsubscribeDetailFn: () => void = () => undefined;
		let unregisterRuntimeFn: () => void = () => undefined;
		let liveRuntime: Runtime | undefined;
		const settled = Deferred.makeUnsafe<void, unknown>();
		// Register before acquisition: the parent must also join an aborted, still-initializing canvas.
		const unregisterSceneFn = RendererRuntime.runSync(
			interaction.registerFx({
				cancelFn: () => {
					if (!released && liveRuntime !== undefined)
						RendererRuntime.runSync(liveRuntime.cancelInteractionFx);
				},
				closeFx: Effect.sync(() => controller.abort()).pipe(
					Effect.andThen(Deferred.await(settled)),
					// Retirement has no expected failure channel; preserve every reason when promoting acquisition errors.
					Effect.catchCause((cause) =>
						Effect.failCause(
							Cause.fromReasons(
								cause.reasons.map((reason) =>
									Cause.isFailReason(reason)
										? Cause.makeDieReason(reason.error).annotate(
												Cause.reasonAnnotations(reason),
											)
										: reason,
								),
							),
						),
					),
				),
			}),
		);
		if (unregisterSceneFn === null) return;
		void RendererRuntime.runPromiseExit(
			Effect.scoped(
				Effect.gen(function* () {
					const created = yield* Effect.acquireRelease(
						createRuntimeFx(host),
						(runtime) =>
							Effect.sync(() => {
								released = true;
							}).pipe(
								Effect.ensuring(Effect.sync(unsubscribeMenuFn)),
								Effect.ensuring(Effect.sync(unsubscribeDetailFn)),
								Effect.ensuring(Effect.sync(unregisterRuntimeFn)),
								Effect.ensuring(runtime.closeFx),
							),
						{
							interruptible: true,
						},
					);
					liveRuntime = created;
					const syncBlockedFx = Effect.suspend(() =>
						controller.signal.aborted || released
							? Effect.void
							: created.setInteractionBlockedFx(
									isMenuBlockedFn() || readDetailPhaseFn() !== "closed",
								),
					);
					const syncBlockedFn = () => {
						const exit = RendererRuntime.runSyncExit(syncBlockedFx);
						if (Exit.isFailure(exit))
							game.reportCriticalFailureFn("game-presentation", exit.cause);
					};
					// Observe exact owners; a retired callback can never update a successor scene.
					yield* Effect.sync(() => {
						unsubscribeMenuFn = subscribeMenuFn(syncBlockedFn);
						unsubscribeDetailFn = subscribeDetailFn(syncBlockedFn);
					});
					// Acquisition may have outlived several overlay transitions.
					yield* syncBlockedFx;
					if (controller.signal.aborted || released) return yield* Effect.interrupt;
					unregisterRuntimeFn = onRuntimeReadyFn?.(created) ?? (() => undefined);
					yield* Effect.never;
				}),
			),
			{
				signal: controller.signal,
			},
		).then((exit) => {
			// Notification cleanup is part of the same receipt as scene teardown.
			const finalExit = Effect.runSyncExit(
				Effect.suspend(() => exit).pipe(Effect.ensuring(Effect.sync(unregisterSceneFn))),
			);
			Effect.runSync(
				Deferred.done(
					settled,
					controller.signal.aborted &&
						Exit.isFailure(finalExit) &&
						Cause.hasInterruptsOnly(finalExit.cause)
						? Exit.void
						: finalExit,
				),
			);
			if (Exit.isFailure(finalExit) && !Cause.hasInterruptsOnly(finalExit.cause)) {
				if (controller.signal.aborted)
					console.error("Pixi board scene failed to close.", finalExit.cause);
				// An unmounted scene may finish before a parent starts waiting for its receipt.
				game.reportCriticalFailureFn("game-presentation", finalExit.cause);
			}
		});
		return () => controller.abort();
	}, [
		createRuntimeFx,
		game,
		interaction,
		onRuntimeReadyFn,
		isMenuBlockedFn,
		readDetailPhaseFn,
		subscribeMenuFn,
		subscribeDetailFn,
	]);
	return {
		hostRef,
	};
};
