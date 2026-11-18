import { Cause, Deferred, Effect, Exit } from "effect";
import { useLayoutEffect, useRef } from "react";

import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { promoteCauseFailuresFn } from "~/application-diagnostics/fn/promoteCauseFailuresFn";
import type { GameEngine } from "~/playable-game/type/GameEngine";
import { createGameCursorFx } from "~/game-scene/fx/createGameCursorFx";

/** Keeps cursor ownership alive across Board, Item Detail and Game Menu. */
export const useGameCursor = (game: GameEngine) => {
	const hostRef = useRef<HTMLElement>(null);
	useLayoutEffect(() => {
		const host = hostRef.current;
		if (host === null) return;
		const controller = new AbortController();
		const settled = Deferred.makeUnsafe<void, unknown>();
		const unregisterFn = RendererRuntime.runSync(
			game.presentation.registerFx(
				Effect.sync(() => controller.abort()).pipe(
					Effect.andThen(Deferred.await(settled)),
					// Retirement has no expected failure channel; keep every acquisition/cleanup reason.
					Effect.catchCause((cause) => Effect.failCause(promoteCauseFailuresFn(cause))),
				),
			),
		);
		if (unregisterFn === null) return;
		void RendererRuntime.runPromiseExit(
			Effect.scoped(
				Effect.gen(function* () {
					yield* Effect.acquireRelease(
						createGameCursorFx({
							host,
							game,
						}),
						(cursor) => cursor.closeFx,
						{
							interruptible: true,
						},
					);
					yield* Effect.never;
				}),
			),
			{
				signal: controller.signal,
			},
		).then((exit) => {
			const receipt =
				controller.signal.aborted &&
				Exit.isFailure(exit) &&
				Cause.hasInterruptsOnly(exit.cause)
					? Exit.void
					: exit;
			try {
				// Keep failed cleanup joinable even after React has removed this exact shell.
				if (Exit.isFailure(receipt))
					game.reportCriticalFailureFn("game-presentation", receipt.cause);
				else unregisterFn();
			} finally {
				RendererRuntime.runSync(Deferred.done(settled, receipt));
			}
		});
		return () => controller.abort();
	}, [
		game,
	]);
	return hostRef;
};
