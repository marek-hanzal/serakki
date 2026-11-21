import type { GamePresentation } from "~/playable-game/type/GamePresentation";
import { Cause, Effect, Fiber } from "effect";
import { useCallback, useLayoutEffect } from "react";

import { RendererLifecycle } from "~/application-runtime/service/RendererLifecycle";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { useGameMenuControl } from "~/game-menu/ui/useGameMenuControl";
import type { GameWorkerClient } from "~/game-worker/type/GameWorkerClient";

/** Both playback readers close admission synchronously and join their exact accepted Fiber before unregistering. */
const bindPlaybackReaderFx = Effect.fn("bindPlaybackReaderFx")(function* (
	presentation: GamePresentation,
	fiber: Fiber.Fiber<void>,
	retireFn: () => void,
) {
	const closeFx = Effect.sync(retireFn).pipe(
		Effect.andThen(Fiber.interrupt(fiber)),
		Effect.asVoid,
	);
	const unregisterFn = yield* presentation.registerFx(closeFx);
	if (unregisterFn === null) RendererRuntime.runFork(closeFx);
	return () => {
		retireFn();
		RendererRuntime.runFork(closeFx.pipe(Effect.ensuring(Effect.sync(() => unregisterFn?.()))));
	};
});

/** Installed-game menu owns playback until its exit completes; native wake never closes it. */
export const useGameMenuPlayback = (
	game: Pick<GameWorkerClient, "setPauseReasonFn" | "failStopFn"> & {
		readonly presentation: GamePresentation;
	},
) => {
	const { presentation } = game;
	const { phase, openForSystemPauseFn } = useGameMenuControl();
	const closed = phase === "closed";
	const reportFailureFn = useCallback(
		(cause: Cause.Cause<unknown>) => {
			if (Cause.hasInterruptsOnly(cause)) return;
			// The exact Game's fatal owner and resource boundary already publish this failure.
			game.failStopFn("presentation", cause);
		},
		[
			game,
		],
	);

	useLayoutEffect(() => {
		let active = true;
		const fiber = RendererRuntime.runFork(
			Effect.scoped(
				Effect.gen(function* () {
					const lifecycle = yield* RendererLifecycle;
					if (!active) return;
					yield* lifecycle.subscribeSystemPauseFx(() => {
						if (active && !presentation.isRetiredFn()) openForSystemPauseFn();
					});
					yield* Effect.never;
				}),
			).pipe(
				Effect.onError((cause) => Effect.sync(() => reportFailureFn(cause))),
				Effect.catchCause(() => Effect.void),
			),
		);
		return RendererRuntime.runSync(
			bindPlaybackReaderFx(presentation, fiber, () => {
				active = false;
			}),
		);
	}, [
		openForSystemPauseFn,
		reportFailureFn,
		presentation,
	]);

	useLayoutEffect(() => {
		let active = true;
		const fiber = RendererRuntime.runFork(
			Effect.suspend(() =>
				active && !presentation.isRetiredFn()
					? Effect.tryPromise(() => game.setPauseReasonFn("menu", !closed))
					: Effect.void,
			).pipe(Effect.catchCause((cause) => Effect.sync(() => reportFailureFn(cause)))),
		);
		return RendererRuntime.runSync(
			bindPlaybackReaderFx(presentation, fiber, () => {
				active = false;
			}),
		);
	}, [
		closed,
		game,
		reportFailureFn,
		presentation,
	]);
};
