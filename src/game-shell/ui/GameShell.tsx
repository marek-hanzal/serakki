import { type PropsWithChildren, type ReactNode, useEffect } from "react";

import { useGameEngine } from "~/game-presentation/ui/useGameEngine";
import { usePackageGameEngine } from "~/game-presentation/ui/useGameEngine";
import { GameMenuProvider } from "~/game-menu/ui/GameMenuProvider";
import { useGameMenuControl } from "~/game-menu/ui/GameMenuProvider";
import { useGameMenuPlayback } from "~/game-menu/ui/useGameMenuPlayback";
import { useCloseItemDetail } from "~/item-detail-frame/ui/useCloseItemDetail";
import { useItemDetailControl } from "~/item-detail-frame/ui/useItemDetailControl";
import { ItemDetailModal } from "~/item-detail/ui/ItemDetailModal";
import { ItemDetailProvider } from "~/item-detail-frame/ui/ItemDetailProvider";
import { RouteBackdrop } from "~/application-shell/ui/RouteBackdrop";
import { PixiGameProvider } from "~/game-scene/ui/PixiGameRuntime";
import type { GameEngine } from "~/playable-game/type/GameEngine";
import type { Game } from "~/installed-game/type/Game";

type GameShellRoutePresentation = "embedded" | "embedded-transition" | "fullscreen";

const gameBoardViewTransitionName = "serakki-game-board";
const editorGameBoardViewTransitionName = "serakki-editor-game-board";

/** Keeps the shell's higher overlay from competing with its owned Item Detail. */
const ItemDetailOverlayPrecedence = () => {
	const gameMenu = useGameMenuControl();
	const itemDetail = useItemDetailControl();
	const closeItemDetailFn = useCloseItemDetail();
	useEffect(() => {
		if (
			gameMenu.phase === "closed" ||
			gameMenu.phase === "exiting" ||
			itemDetail.state.phase === "closed"
		) {
			return;
		}
		closeItemDetailFn({
			restoreFocus: false,
		});
	}, [
		closeItemDetailFn,
		gameMenu.phase,
		itemDetail.state.phase,
	]);
	return null;
};

const GameSceneBackdrop = ({
	routePresentation,
}: {
	readonly routePresentation: GameShellRoutePresentation;
}) =>
	routePresentation === "fullscreen" ? (
		<RouteBackdrop
			className="pointer-events-none absolute inset-0 z-0 bg-[var(--ak-game-shell-background)]"
			dataUi="GameSceneBackdrop"
		/>
	) : (
		<div
			className="pointer-events-none absolute inset-0 z-0 bg-[var(--ak-game-shell-background)]"
			data-ui="GameSceneBackdrop"
		/>
	);

const GameTileScene = ({
	children,
	routePresentation,
}: PropsWithChildren<{
	readonly routePresentation: GameShellRoutePresentation;
}>) => (
	<div
		className="relative isolate z-10 size-full min-h-0 min-w-0"
		data-ui="TileScene"
		style={
			{
				fullscreen: {
					viewTransitionName: gameBoardViewTransitionName,
				},
				"embedded-transition": {
					viewTransitionName: editorGameBoardViewTransitionName,
				},
				embedded: undefined,
			}[routePresentation]
		}
	>
		<div
			className="size-full min-h-0 min-w-0"
			data-ui="GameSceneContent"
		>
			{children}
		</div>
	</div>
);

const GameShellLayers = ({
	children,
	game,
	menu,
	routePresentation,
}: PropsWithChildren<{
	readonly game: GameEngine;
	readonly menu?: ReactNode;
	readonly routePresentation: GameShellRoutePresentation;
}>) => {
	return (
		<>
			<ItemDetailProvider game={game}>
				<PixiGameProvider>
					<ItemDetailOverlayPrecedence />
					<GameTileScene routePresentation={routePresentation}>{children}</GameTileScene>
					<ItemDetailModal />
				</PixiGameProvider>
			</ItemDetailProvider>
			{menu}
		</>
	);
};

/**
 * React owner for route composition, focusable overlays and their precedence
 * across Board navigation. The provider order is intentional: Item
 * Detail stays attached to the renderer scene, while Game Menu is the higher
 * interaction owner and the shell dismisses Detail before both overlays can
 * compete for focus.
 *
 * Gameplay remains outside this shell. Pixi surfaces present canonical game
 * projections and issue commands; neither React nor Pixi may infer committed
 * move/swap outcomes. Tile input also stays immediate: each surface selects
 * primary actions or Item Detail from its click mapping without introducing
 * delayed or double-click arbitration here.
 */
export const PlayableGameShell = ({
	children,
	menu,
	routePresentation,
}: PropsWithChildren<{
	readonly menu?: ReactNode;
	readonly routePresentation: GameShellRoutePresentation;
}>) => {
	const game = useGameEngine();
	return (
		<main
			className="relative isolate size-full min-h-0 min-w-0 overflow-hidden bg-[var(--ak-game-shell-background)] text-foreground outline-none"
			data-ui="GameShell"
			tabIndex={-1}
		>
			<GameSceneBackdrop routePresentation={routePresentation} />
			<GameMenuProvider keyboardEnabled={menu !== undefined}>
				<GameShellLayers
					game={game}
					menu={menu}
					routePresentation={routePresentation}
				>
					{children}
				</GameShellLayers>
			</GameMenuProvider>
		</main>
	);
};

/** Installed-package menu binds presentation to real playback and native host pauses. */
const InstalledGameMenu = ({ game, menu }: { readonly game: Game; readonly menu: ReactNode }) => {
	useGameMenuPlayback(game);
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
