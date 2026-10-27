import { Cause, Effect, Exit } from "effect";
import { useCallback } from "react";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { GameOnboardingPreferences } from "~/game-onboarding/service/GameOnboardingPreferences";
import { PlayableBoard } from "~/game-shell/ui/PlayableBoard";
import { usePackageGameEngine } from "~/game-presentation/ui/usePackageGameEngine";
import { acknowledgeGameEntryFx } from "~/game-runtime/fx/acknowledgeGameEntryFx";
import { RuntimeSaveFx } from "~/game-persistence/service/RuntimeSaveFx";

/** Only the installed player's ready Board acknowledges entry; practice and Studio never do. */
export const EnteredGameBoard = () => {
	const game = usePackageGameEngine();
	const onBoardRuntimeReadyFn = useCallback(() => {
		const controller = new AbortController();
		void RendererRuntime.runPromiseExit(
			Effect.gen(function* () {
				const preferences = yield* GameOnboardingPreferences;
				yield* game.runFx(
					Effect.gen(function* () {
						if (!(yield* acknowledgeGameEntryFx())) return;
						// Publish the entry's preference before a later Settings reset can be accepted.
						yield* preferences
							.writeFx(true)
							.pipe(
								Effect.catchCause((cause) =>
									Effect.logWarning(
										"Game entry preference acknowledgement failed.",
										cause,
									),
								),
							);
						yield* RuntimeSaveFx.pipe(
							Effect.flatMap((save) => save.flush),
							Effect.onError((cause) =>
								Effect.sync(() => game.failStopFn("autosave", cause)),
							),
						);
					}).pipe(Effect.uninterruptible),
				);
			}),
			{
				signal: controller.signal,
			},
		).then((exit) => {
			if (Exit.isFailure(exit) && !Cause.hasInterruptsOnly(exit.cause))
				console.error("Game entry acknowledgement failed.", exit.cause);
		});
		return () => controller.abort();
	}, [
		game,
	]);
	return (
		<PlayableBoard
			reveal
			onBoardRuntimeReadyFn={onBoardRuntimeReadyFn}
		/>
	);
};
