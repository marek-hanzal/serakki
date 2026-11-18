import { Cause, Exit } from "effect";
import { useCallback } from "react";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { acknowledgeEnteredGameBoardFx } from "~/game-onboarding/fx/acknowledgeEnteredGameBoardFx";
import { usePackageGameEngine } from "~/game-presentation/ui/usePackageGameEngine";

export namespace useEnteredGameBoardController {
	export interface Output {
		readonly onBoardRuntimeReadyFn: () => () => void;
	}
}

/** Binds the installed player's actual Board readiness and retirement to entry settlement. */
export const useEnteredGameBoardController = (): useEnteredGameBoardController.Output => {
	const game = usePackageGameEngine();
	const onBoardRuntimeReadyFn = useCallback(() => {
		const controller = new AbortController();
		void RendererRuntime.runPromiseExit(acknowledgeEnteredGameBoardFx(game), {
			signal: controller.signal,
		}).then((exit) => {
			if (Exit.isFailure(exit) && !Cause.hasInterruptsOnly(exit.cause))
				console.error("Game entry acknowledgement failed.", exit.cause);
		});
		return () => controller.abort();
	}, [
		game,
	]);
	return {
		onBoardRuntimeReadyFn,
	};
};
