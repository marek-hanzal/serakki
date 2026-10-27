import { Exit, Scope } from "effect";
import { useCallback } from "react";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { frameTutorialBoardFx } from "~/game-onboarding/fx/frameTutorialBoardFx";
import type { TutorialTemplateUid } from "~/game-onboarding/type/TutorialTemplateUid";
import type { MainRuntime } from "~/game-scene/service/MainRuntime";

export namespace usePracticeBoardController {
	export interface Props {
		readonly templateUid: TutorialTemplateUid;
	}

	export interface Output {
		readonly onRuntimeReadyFn: (runtime: MainRuntime) => () => void;
	}
}

/** Gives each ready practice canvas its own framing lifetime, retired by the scene callback. */
export const usePracticeBoardController = ({
	templateUid,
}: usePracticeBoardController.Props): usePracticeBoardController.Output => {
	const onRuntimeReadyFn = useCallback(
		(runtime: MainRuntime) => {
			const scope = RendererRuntime.runSync(Scope.make());
			RendererRuntime.runSync(
				frameTutorialBoardFx({
					runtime,
					templateUid,
				}).pipe(Scope.provide(scope)),
			);
			return () => RendererRuntime.runSync(Scope.close(scope, Exit.void));
		},
		[
			templateUid,
		],
	);
	return {
		onRuntimeReadyFn,
	};
};
