import { Cause, Effect, Exit } from "effect";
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
	const { readPhaseFn: readMenuPhaseFn, subscribeFn: subscribeMenuFn } = useGameMenuControl();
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
		let unregisterInteractionFn: () => void = () => undefined;
		let unregisterRuntimeFn: () => void = () => undefined;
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
								Effect.ensuring(Effect.sync(unregisterInteractionFn)),
								Effect.ensuring(Effect.sync(unregisterRuntimeFn)),
								Effect.ensuring(runtime.closeFx),
							),
						{
							interruptible: true,
						},
					);
					const syncBlockedFx = Effect.suspend(() =>
						controller.signal.aborted || released
							? Effect.void
							: created.setInteractionBlockedFx(
									readMenuPhaseFn() !== "closed" ||
										readDetailPhaseFn() !== "closed",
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
					unregisterInteractionFn = yield* interaction.registerFx(() =>
						RendererRuntime.runSync(created.cancelInteractionFx),
					);
					unregisterRuntimeFn = onRuntimeReadyFn?.(created) ?? (() => undefined);
					yield* Effect.never;
				}),
			),
			{
				signal: controller.signal,
			},
		).then((exit) => {
			if (Exit.isFailure(exit) && !Cause.hasInterruptsOnly(exit.cause)) {
				if (controller.signal.aborted)
					console.error("Pixi board scene failed to close.", exit.cause);
				else game.reportCriticalFailureFn("game-presentation", exit.cause);
			}
		});
		return () => controller.abort();
	}, [
		createRuntimeFx,
		game,
		interaction,
		onRuntimeReadyFn,
		readMenuPhaseFn,
		readDetailPhaseFn,
		subscribeMenuFn,
		subscribeDetailFn,
	]);
	return {
		hostRef,
	};
};
