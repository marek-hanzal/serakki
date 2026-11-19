import { createClientOnlyFn } from "@tanstack/react-start";
import { PlayableBoard } from "~/game-shell/ui/PlayableBoard";
import { useAtomValue } from "@effect/atom-react";
import { useCallback } from "react";
import { StudioBoardGameResourceOwnerAtom } from "~studio/studio-board/atom/StudioBoardGameResourceOwnerAtom";
import { useGameEngine } from "~/game-presentation/ui/useGameEngine";
import type { MainRuntime } from "~/game-scene/service/MainRuntime";

const StudioPlayableBoard = () => {
	const owner = useAtomValue(StudioBoardGameResourceOwnerAtom);
	const game = useGameEngine();
	const onBoardRuntimeReadyFn = useCallback(
		(runtime: MainRuntime) =>
			owner?.registerSceneCaptureFn(
				game,
				runtime.capturePngFx,
				runtime.waitForSpaceFx,
				runtime.canvas,
			) ?? (() => undefined),
		[
			owner,
			game,
		],
	);
	return (
		<PlayableBoard
			cheatAlwaysAvailable
			edgePan={false}
			onBoardRuntimeReadyFn={onBoardRuntimeReadyFn}
		/>
	);
};
export const StudioProjectIdBoardIndexView = {
	component: createClientOnlyFn(StudioPlayableBoard),
};
