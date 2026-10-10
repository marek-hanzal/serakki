import { Cause, Effect, Fiber } from "effect";
import { useCallback, useEffect, useState } from "react";

import { RendererLifecycle } from "~/application-runtime/service/RendererLifecycle";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { useGameMenuControl } from "~/game-menu/ui/GameMenuProvider";
import { GameLoopFx } from "~/game-tick/service/GameLoopFx";
import type { GameSession } from "~/game-session/type/GameSession";

/** Installed-game menu owns playback until its exit completes; native wake never closes it. */
export const useGameMenuPlayback = (game: GameSession) => {
	const { phase, openForSystemPauseFn } = useGameMenuControl();
	const closed = phase === "closed";
	const [failure, setFailureFn] = useState<Cause.Cause<unknown>>();
	const reportFailureFn = useCallback(
		(cause: Cause.Cause<unknown>) => {
			if (Cause.hasInterruptsOnly(cause)) return;
			game.failStopFn("ui", cause);
			setFailureFn(cause);
		},
		[
			game,
		],
	);

	useEffect(() => {
		const fiber = RendererRuntime.runFork(
			Effect.scoped(
				Effect.gen(function* () {
					const lifecycle = yield* RendererLifecycle;
					yield* lifecycle.subscribeSystemPauseFx(openForSystemPauseFn);
					yield* Effect.never;
				}),
			).pipe(Effect.catchCause((cause) => Effect.sync(() => reportFailureFn(cause)))),
		);
		return () => {
			RendererRuntime.runFork(Fiber.interrupt(fiber));
		};
	}, [
		openForSystemPauseFn,
		reportFailureFn,
	]);

	useEffect(() => {
		const fiber = RendererRuntime.runFork(
			game
				.runFx(
					GameLoopFx.pipe(Effect.flatMap((loop) => (closed ? loop.resume : loop.pause))),
				)
				.pipe(Effect.catchCause((cause) => Effect.sync(() => reportFailureFn(cause)))),
		);
		// Retire a pending command, never resume a game being left or replaced.
		return () => {
			RendererRuntime.runFork(Fiber.interrupt(fiber));
		};
	}, [
		closed,
		game,
		reportFailureFn,
	]);

	if (failure !== undefined) throw failure;
};
