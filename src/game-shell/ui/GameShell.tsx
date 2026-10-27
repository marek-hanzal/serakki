import type { PropsWithChildren, ReactNode } from "react";
import { usePackageGameEngine } from "~/game-presentation/ui/usePackageGameEngine";
import { useGameMenuPlayback } from "~/game-menu/ui/useGameMenuPlayback";
import { PlayableGameShell } from "~/game-shell/ui/PlayableGameShell";
import type { PackageGameEngine as Game } from "~/installed-game/type/PackageGameEngine";

/** Installed-package menu binds presentation to real playback and native host pauses. */
const InstalledGameMenu = ({ game, menu }: { readonly game: Game; readonly menu: ReactNode }) => {
	useGameMenuPlayback(game, game.presentation);
	return menu;
};

/** Adds installed-package Game Menu actions to the shared gameplay shell. */
export function GameShell({
	children,
	menu,
}: PropsWithChildren<{
	readonly menu: ReactNode;
}>) {
	const game = usePackageGameEngine();
	return (
		<PlayableGameShell
			menu={
				<InstalledGameMenu
					game={game}
					menu={menu}
				/>
			}
			routePresentation="fullscreen"
		>
			{children}
		</PlayableGameShell>
	);
}
