import { useNavigate, useRouter } from "@tanstack/react-router";
import { useLayoutEffect, useMemo } from "react";
import { match } from "ts-pattern";
import type { PackageGameEngine as Game } from "~/installed-game/type/PackageGameEngine";
import type { GameMenuNavigation } from "~/game-menu/type/GameMenuNavigation";
import { GameMenuDialog } from "~/game-menu/ui/GameMenuDialog";
import { useGameMenuActions } from "~/game-menu/ui/useGameMenuActions";
import { useGameMenuControl } from "~/game-menu/ui/useGameMenuControl";
import { useGameMenuPlayback } from "~/game-menu/ui/useGameMenuPlayback";
import { ModalStyle } from "~/primitive/constant/ModalStyle";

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

/**
 * Renders the active game overlay through one explicit enter/open/exit lifecycle. Desktop routes
 * own their action loaders; the menu binds to real playback and native host pauses.
 */
export const RoutedGameMenu = ({ game }: { readonly game: Game }) => {
	useGameMenuPlayback(game);
	const navigation = useRoutedGameMenuNavigation(game);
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
