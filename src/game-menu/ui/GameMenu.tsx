import { useGameMenuActions } from "~/game-menu/ui/useGameMenuActions";
import { match } from "ts-pattern";

import type { PackageGameEngine as Game } from "~/installed-game/type/PackageGameEngine";
import { ModalStyle } from "~/ui/constant/ModalStyle";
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
			actions.notice === null ? null : (
				<div
					data-ui="GameSaveNotice"
					className={`${ModalStyle.panel} pointer-events-none absolute bottom-6 left-1/2 z-[90] -translate-x-1/2 px-4 py-2 text-sm`}
				>
					{actions.notice}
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
