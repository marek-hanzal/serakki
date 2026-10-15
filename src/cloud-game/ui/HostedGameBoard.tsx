import { GameMenu } from "~/game-menu/ui/GameMenu";
import { usePackageGameEngine } from "~/game-presentation/ui/useGameEngine";
import { useContext } from "react";
import { GameShell } from "~/game-shell/ui/GameShell";
import { PlayableBoard } from "~/game-shell/ui/PlayableBoard";
import { PlayableGameResources } from "~/game-shell/ui/PlayableGameResources";
import { HostedGameNavigationContext } from "./HostedGameContext";
import { useHostedBoardPlayback } from "./useHostedBoardPlayback";

export const HostedGameBoard = () => {
	const game = usePackageGameEngine();
	const navigation = useContext(HostedGameNavigationContext);
	useHostedBoardPlayback();
	if (navigation === undefined) throw new Error("Hosted Game navigation is unavailable.");
	return (
		<PlayableGameResources>
			<GameShell
				menu={
					<GameMenu
						game={game}
						navigation={navigation}
					/>
				}
			>
				<PlayableBoard />
			</GameShell>
		</PlayableGameResources>
	);
};
