import { GameMenu } from "~/game-menu/ui/GameMenu";
import { usePackageGameEngine } from "~/game-presentation/ui/usePackageGameEngine";
import { useContext } from "react";
import { GameShell } from "~/game-shell/ui/GameShell";
import { EnteredGameBoard } from "~/game-onboarding/ui/EnteredGameBoard";
import { PlayableGameResources } from "~/game-shell/ui/PlayableGameResources";
import { HostedGameNavigationContext } from "~/cloud-game/ui/HostedGameNavigationContext";
import { useHostedBoardPlayback } from "~/cloud-game/ui/useHostedBoardPlayback";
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
				<EnteredGameBoard />
			</GameShell>
		</PlayableGameResources>
	);
};
