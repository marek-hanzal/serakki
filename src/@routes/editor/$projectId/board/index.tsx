import { createFileRoute } from "@tanstack/react-router";
import { PlayableBoard } from "~/game-shell/ui/PlayableBoard";
import { useAtomValue } from "@effect/atom-react";
import { useCallback } from "react";

import { EditorBoardGameResourceOwnerAtom } from "~/editor-board/atom/EditorBoardGameResourceOwnerAtom";
import { useGameEngine } from "~/game-presentation/ui/useGameEngine";
import type { MainRuntime } from "~/game-scene/service/MainRuntime";

const EditorPlayableBoard = () => {
	const owner = useAtomValue(EditorBoardGameResourceOwnerAtom);
	const game = useGameEngine();
	const onBoardRuntimeReadyFn = useCallback(
		(runtime: MainRuntime) =>
			owner?.registerSceneCaptureFn(game, runtime.capturePngFx) ?? (() => undefined),
		[
			owner,
			game,
		],
	);
	return (
		<PlayableBoard
			cheatAlwaysAvailable
			onBoardRuntimeReadyFn={onBoardRuntimeReadyFn}
		/>
	);
};

export const Route = createFileRoute("/editor/$projectId/board/")({
	component: EditorPlayableBoard,
});
