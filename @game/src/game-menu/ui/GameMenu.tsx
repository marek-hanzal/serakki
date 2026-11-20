import { useGameMenuActions } from "~/game-menu/ui/useGameMenuActions";
import { match } from "ts-pattern";

import type { PackageGameEngine as Game } from "~/installed-game/type/PackageGameEngine";
import { ModalStyle } from "~/primitive/constant/ModalStyle";
import { GameMenuDialog } from "~/game-menu/ui/GameMenuDialog";
import { useGameMenuControl } from "~/game-menu/ui/useGameMenuControl";
import type { GameMenuNavigation } from "~/game-menu/type/GameMenuNavigation";

/** Renders the active game overlay through one explicit enter/open/exit lifecycle. */
export const GameMenu = ({
	game,
	navigation,
}: {
	readonly game: Game;
	readonly navigation: GameMenuNavigation;
}) => {
	const { phase } = useGameMenuControl();
	const actions = useGameMenuActions({
		game,
		phase,
		navigation,
	});
	return match(phase)
		.with("closed", () =>
			actions.status === null ? null : (
				<div
					data-ui="GameSaveNotice"
					className={`${ModalStyle.panel} pointer-events-none absolute right-6 bottom-6 z-[90] px-4 py-2 text-right text-sm`}
				>
					{actions.status}
				</div>
			),
		)
		.with("entering", "open", "exiting", (activePhase) => (
			<GameMenuDialog
				game={game}
				actions={actions}
				phase={activePhase}
			/>
		))
		.exhaustive();
};
