import { useNavigate } from "@tanstack/react-router";
import type { PackageGameEngine as Game } from "~/installed-game/type/PackageGameEngine";
import { GameMenu } from "~/game-menu/ui/GameMenu";

/** Desktop routes own their action loaders; the shared menu owns command admission. */
export const RoutedGameMenu = ({ game }: { readonly game: Game }) => {
	const navigateFn = useNavigate();
	const params = {
		packageId: game.directory.packageId,
	};
	return (
		<GameMenu
			game={game}
			navigation={{
				mainMenuFn: () =>
					navigateFn({
						to: "/desktop/game/$packageId/action/leave",
						params,
						search: {
							destination: "main-menu",
						},
					}),
				loadFn: (slot) =>
					navigateFn({
						to: "/desktop/game/$packageId/action/load",
						params,
						search: {
							slot,
						},
					}),
				hardResetFn: () =>
					navigateFn({
						to: "/desktop/game/$packageId/action/reset",
						params,
					}),
			}}
		/>
	);
};
