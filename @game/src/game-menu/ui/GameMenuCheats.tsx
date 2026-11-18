import type { Game } from "~/installed-game/type/Game";
import { Cheats } from "~/game-cheat/ui/Cheats";
import { useCheatsController } from "~/game-cheat/ui/useCheatsController";
import { GameMenuPanel } from "~/game-menu/ui/GameMenuPanel";

/** Borrows the paused exact Game; closing the card never leaves its Board. */
export const GameMenuCheats = ({
	game,
	onCloseFn,
}: {
	readonly game: Game;
	readonly onCloseFn: () => boolean;
}) => {
	const controller = useCheatsController({
		game,
		onCloseFn,
	});
	return (
		<GameMenuPanel
			dataUi="GameMenuCheats"
			disabled={controller.model.blocked}
			onCloseFn={controller.onBackFn}
		>
			<Cheats
				model={controller.model}
				onBackFn={controller.onBackFn}
			/>
		</GameMenuPanel>
	);
};
