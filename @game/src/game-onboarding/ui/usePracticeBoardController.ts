import { Exit, Scope } from "effect";
import { useCallback } from "react";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { frameTutorialBoardFx } from "~/game-onboarding/fx/frameTutorialBoardFx";
import type { TutorialSpaceUid } from "~/game-onboarding/type/TutorialSpaceUid";
import type { MainRuntime } from "~/game-scene/service/MainRuntime";

export namespace usePracticeBoardController {
	export interface Props {
		readonly spaceUid: TutorialSpaceUid;
	}

	export interface Output {
		readonly onRuntimeReadyFn: (runtime: MainRuntime) => () => void;
	}
}

/** Gives each ready practice canvas its own framing lifetime, retired by the scene callback. */
export const usePracticeBoardController = ({
	spaceUid,
}: usePracticeBoardController.Props): usePracticeBoardController.Output => {
	const onRuntimeReadyFn = useCallback(
		(runtime: MainRuntime) => {
			const scope = RendererRuntime.runSync(Scope.make());
			RendererRuntime.runSync(
				frameTutorialBoardFx({
					runtime,
					spaceUid,
				}).pipe(Scope.provide(scope)),
			);
			return () => RendererRuntime.runSync(Scope.close(scope, Exit.void));
		},
		[
			spaceUid,
		],
	);
	return {
		onRuntimeReadyFn,
	};
};
