import { Cause, Effect, Fiber } from "effect";
import { useCallback, useLayoutEffect } from "react";

import { RendererLifecycle } from "~/application-runtime/service/RendererLifecycle";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { useGameMenuControl } from "~/game-menu/ui/useGameMenuControl";
import { GameLoopFx } from "~/game-tick/service/GameLoopFx";
import type { GameSession } from "~/game-session/type/GameSession";

/** Installed-game menu owns playback until its exit completes; native wake never closes it. */
export const useGameMenuPlayback = (game: GameSession) => {
	const { phase, openForSystemPauseFn } = useGameMenuControl();
	const closed = phase === "closed";
	const reportFailureFn = useCallback(
		(cause: Cause.Cause<unknown>) => {
			if (Cause.hasInterruptsOnly(cause)) return;
			// The exact Game's fatal owner and resource boundary already publish this failure.
			game.failStopFn("ui", cause);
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
						if (active) openForSystemPauseFn();
					});
					yield* Effect.never;
				}),
			).pipe(
				Effect.onError((cause) => Effect.sync(() => reportFailureFn(cause))),
				Effect.catchCause(() => Effect.void),
			),
		);
		return () => {
			// Logical retirement precedes scoped unsubscribe and any already queued host callback.
			active = false;
			RendererRuntime.runFork(Fiber.interrupt(fiber));
		};
	}, [
		openForSystemPauseFn,
		reportFailureFn,
	]);

	useLayoutEffect(() => {
		let active = true;
		const fiber = RendererRuntime.runFork(
			Effect.suspend(() =>
				active
					? game.runFx(
							GameLoopFx.pipe(
								Effect.flatMap((loop) => (closed ? loop.resume : loop.pause)),
								// Caller interruption joins the delegate but discards its Exit. Report here
								// so a failed accepted rebase still reaches its exact Game after Board leave.
								Effect.onError((cause) =>
									Effect.sync(() => reportFailureFn(cause)),
								),
							),
						)
					: Effect.void,
			).pipe(Effect.catchCause((cause) => Effect.sync(() => reportFailureFn(cause)))),
		);
		return () => {
			active = false;
			// Retire the waiter and join accepted work; never resume a departing Game in cleanup.
			RendererRuntime.runFork(Fiber.interrupt(fiber));
		};
	}, [
		closed,
		game,
		reportFailureFn,
	]);
};
