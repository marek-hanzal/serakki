import { Cause, Effect, Exit } from "effect";
import { useCallback } from "react";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { GameOnboardingPreferences } from "~/game-onboarding/service/GameOnboardingPreferences";
import { PlayableBoard } from "~/game-shell/ui/PlayableBoard";

/** Only the installed player's ready Board acknowledges entry; practice and Studio never do. */
export const EnteredGameBoard = () => {
	const onBoardRuntimeReadyFn = useCallback(() => {
		const controller = new AbortController();
		void RendererRuntime.runPromiseExit(
			Effect.gen(function* () {
				const preferences = yield* GameOnboardingPreferences;
				if (!(yield* preferences.readFx)) yield* preferences.markSeenFx;
			}),
			{
				signal: controller.signal,
			},
		).then((exit) => {
			// A preference receipt cannot invalidate an otherwise playable Game.
			if (Exit.isFailure(exit) && !Cause.hasInterruptsOnly(exit.cause))
				console.error("Game entry acknowledgement failed.", exit.cause);
		});
		return () => controller.abort();
	}, []);
	return <PlayableBoard onBoardRuntimeReadyFn={onBoardRuntimeReadyFn} />;
};
