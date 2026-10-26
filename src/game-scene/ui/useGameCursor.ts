import { Cause, Effect, Exit } from "effect";
import { useLayoutEffect, useRef } from "react";

import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import type { GameEngine } from "~/playable-game/type/GameEngine";
import { createGameCursorFx } from "~/game-scene/fx/createGameCursorFx";

/** Keeps cursor ownership alive across Board, Introduction, Item Detail and Game Menu. */
export const useGameCursor = (game: GameEngine) => {
	const hostRef = useRef<HTMLElement>(null);
	useLayoutEffect(() => {
		const host = hostRef.current;
		if (host === null) return;
		const controller = new AbortController();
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
			if (Exit.isFailure(exit) && !Cause.hasInterruptsOnly(exit.cause))
				game.reportCriticalFailureFn("game-presentation", exit.cause);
		});
		return () => controller.abort();
	}, [
		game,
	]);
	return hostRef;
};
