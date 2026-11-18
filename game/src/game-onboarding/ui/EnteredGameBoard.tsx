import { useEnteredGameBoardController } from "~/game-onboarding/ui/useEnteredGameBoardController";
import { PlayableBoard } from "~/game-shell/ui/PlayableBoard";

/** Only the installed player's ready Board acknowledges entry; practice and Studio never do. */
export const EnteredGameBoard = () => {
	const { onBoardRuntimeReadyFn } = useEnteredGameBoardController();
	return (
		<PlayableBoard
			reveal
			onBoardRuntimeReadyFn={onBoardRuntimeReadyFn}
		/>
	);
};
