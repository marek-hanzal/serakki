import { Exit, Scope } from "effect";
import { useCallback } from "react";
import { RendererRuntime } from "~/renderer/service/RendererRuntime";
import { frameTutorialBoardFx } from "~/game-onboarding/fx/frameTutorialBoardFx";
import type { MainRuntime } from "~/game-scene/service/MainRuntime";

export namespace usePracticeBoardController {
	export interface Props extends Omit<frameTutorialBoardFx.Props, "runtime"> {}

	export interface Output {
		readonly onRuntimeReadyFn: (runtime: MainRuntime) => () => void;
	}
}

/** Gives each ready practice canvas its own framing lifetime, retired by the scene callback. */
export const usePracticeBoardController = ({
	space,
	framing,
}: usePracticeBoardController.Props): usePracticeBoardController.Output => {
	const onRuntimeReadyFn = useCallback(
		(runtime: MainRuntime) => {
			const scope = RendererRuntime.runSync(Scope.make());
			RendererRuntime.runSync(
				frameTutorialBoardFx({
					runtime,
					space,
					framing,
				}).pipe(Scope.provide(scope)),
			);
			return () => RendererRuntime.runSync(Scope.close(scope, Exit.void));
		},
		[
			space,
			framing,
		],
	);
	return {
		onRuntimeReadyFn,
	};
};
