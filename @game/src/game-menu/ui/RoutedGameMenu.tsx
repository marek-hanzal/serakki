import { useNavigate, useRouter } from "@tanstack/react-router";
import { useLayoutEffect, useMemo } from "react";
import type { PackageGameEngine as Game } from "~/installed-game/type/PackageGameEngine";
import { GameMenu } from "~/game-menu/ui/GameMenu";
import type { GameMenuNavigation } from "~/game-menu/type/GameMenuNavigation";
import { useGameMenuPlayback } from "~/game-menu/ui/useGameMenuPlayback";

/** Captures the source visit before a lookup without owning accepted action-loader settlement. */
const useRoutedGameMenuNavigation = (game: Game): GameMenuNavigation => {
	const router = useRouter();
	const navigateFn = useNavigate();
	const owner = useMemo(
		() => ({
			active: false,
			visit: {},
		}),
		[
			router,
			game,
		],
	);
	useLayoutEffect(() => {
		owner.active = true;
		const unsubscribeFn = router.subscribe("onBeforeNavigate", () => {
			// Back then Forward is another visit even when the original URL/history key returns.
			owner.visit = {};
		});
		return () => {
			owner.active = false;
			owner.visit = {};
			unsubscribeFn();
		};
	}, [
		router,
		owner,
	]);
	const params = {
		packageId: game.directory.packageId,
	};
	return {
		captureLoadAdmissionFn: () => {
			const visit = owner.visit;
			return () => owner.active && owner.visit === visit && router.state.status !== "pending";
		},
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
	};
};

/** Desktop routes own their action loaders and bind the menu to real playback and native host pauses. */
export const RoutedGameMenu = ({ game }: { readonly game: Game }) => {
	useGameMenuPlayback(game);
	const navigation = useRoutedGameMenuNavigation(game);
	return (
		<GameMenu
			game={game}
			navigation={navigation}
		/>
	);
};
