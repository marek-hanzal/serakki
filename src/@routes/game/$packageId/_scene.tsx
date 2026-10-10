import { GameIntroductionGate } from "~/installed-game/ui/GameIntroductionGate";
import { usePackageGameEngine } from "~/game-presentation/ui/useGameEngine";
import { createFileRoute, Outlet } from "@tanstack/react-router";
import { Cause, Effect, Option } from "effect";

import { PlayableGameResources } from "~/game-shell/ui/PlayableGameResources";
import { GameShell } from "~/game-shell/ui/GameShell";
import { GameLoopFx } from "~/game-tick/service/GameLoopFx";
import { readExactCauseFailureFn } from "~/application-diagnostics/fn/readExactCauseFailureFn";
import { GameSessionNotRunningError } from "~/game-session/error/GameSessionNotRunningError";

/**
 * Lifetime boundary for playable Board leaf. Exact-Game audio,
 * cheat admission, menu, Item Detail and renderer providers live here so leaf
 * navigation cannot recreate them or lose in-flight overlay/presentation state.
 * Action and Cheats routes intentionally sit outside this shell.
 */
export const Route = createFileRoute("/game/$packageId/_scene")({
	onLeave: ({ context }) => {
		const game = context.gameEngine;
		void context.rendererRuntime.runPromise(
			game.runFx(GameLoopFx.pipe(Effect.flatMap((loop) => loop.pause))).pipe(
				Effect.catchCause((cause) =>
					Effect.sync(() => {
						if (Cause.hasInterruptsOnly(cause)) return;
						// Action loaders may finalize this session before route commit; composite causes stay fatal.
						const failure = readExactCauseFailureFn(cause);
						if (
							Option.isSome(failure) &&
							failure.value instanceof GameSessionNotRunningError
						)
							return;
						game.failStopFn("ui", cause);
					}),
				),
			),
		);
	},
	component: () => {
		const game = usePackageGameEngine();
		return (
			<GameIntroductionGate
				key={game.diagnosticSessionId}
				game={game}
			>
				<PlayableGameResources>
					<GameShell>
						<Outlet />
					</GameShell>
				</PlayableGameResources>
			</GameIntroductionGate>
		);
	},
});
