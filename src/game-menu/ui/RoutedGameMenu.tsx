import { useNavigate } from "@tanstack/react-router";
import type { Game } from "~/installed-game/type/Game";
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
				settingsFn: () =>
					navigateFn({
						to: "/settings",
					}),
				cheatsFn: () =>
					navigateFn({
						to: "/game/$packageId/cheats",
						params,
					}),
				mainMenuFn: () =>
					navigateFn({
						to: "/game/$packageId/action/leave",
						params,
						search: {
							destination: "main-menu",
						},
					}),
				loadFn: (slot) =>
					navigateFn({
						to: "/game/$packageId/action/load",
						params,
						search: {
							slot,
						},
					}),
				hardResetFn: () =>
					navigateFn({
						to: "/game/$packageId/action/reset",
						params,
					}),
			}}
		/>
	);
};
