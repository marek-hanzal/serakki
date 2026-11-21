import { LoaderCircle } from "lucide-react";
import type { PropsWithChildren, ReactNode } from "react";
import { useGamePresentationRetirement } from "~/game-shell/ui/useGamePresentationRetirement";
import { useGameEngine } from "~/game-presentation/ui/useGameEngine";
import { GameMenuProvider } from "~/game-menu/ui/GameMenuProvider";
import { useGameMenuControl } from "~/game-menu/ui/useGameMenuControl";
import { ItemDetailDialog } from "~/item-detail/ui/ItemDetailDialog";
import { ItemDetailProvider } from "~/item-detail-frame/ui/ItemDetailProvider";
import { RouteBackdrop } from "~/application-shell/ui/RouteBackdrop";
import { GameSceneProvider } from "~/game-scene/ui/GameSceneProvider";
import type { GameEngine } from "~/playable-game/type/GameEngine";
import { useGameCursor } from "~/game-scene/ui/useGameCursor";
import { SpaceTransitionNotice } from "~/game-shell/ui/SpaceTransitionNotice";

type GameShellRoutePresentation = "embedded" | "embedded-transition" | "fullscreen";

const gameBoardViewTransitionName = "serakki-game-board";
const studioGameBoardViewTransitionName = "serakki-studio-game-board";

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
					viewTransitionName: studioGameBoardViewTransitionName,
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
	const gameMenu = useGameMenuControl();
	const {
		sourceRef,
		stillRef,
		retired: retiringScene,
		showStill,
	} = useGamePresentationRetirement({
		presentation: game.presentation,
	});
	return (
		<div
			ref={sourceRef}
			className="contents"
			data-ui="GameShellLayers"
			data-ui-cursor-scope={
				gameMenu.phase === "closed" && gameMenu.activeAction !== null ? "wait" : undefined
			}
		>
			<div
				ref={stillRef}
				className="pointer-events-none absolute inset-0 z-20 bg-[var(--ak-game-shell-background)]"
				data-ui="RetiredBoardStill"
				hidden={!showStill}
			/>
			{!retiringScene && (
				<ItemDetailProvider
					game={game}
					gameMenu={gameMenu}
				>
					<GameSceneProvider>
						<GameTileScene routePresentation={routePresentation}>
							{children}
						</GameTileScene>
						<ItemDetailDialog />
						<SpaceTransitionNotice />
					</GameSceneProvider>
				</ItemDetailProvider>
			)}
			{menu}
			{retiringScene && gameMenu.phase === "closed" ? (
				<LoaderCircle className="pointer-events-none absolute right-8 bottom-8 z-[90] size-6 animate-spin text-accent" />
			) : null}
		</div>
	);
};

/**
 * React owner for route composition, focusable overlays and their precedence
 * across Board navigation. The provider order is intentional: Item
 * Detail stays attached to the renderer scene, while Game Menu is the higher
 * interaction owner and the shell dismisses Detail before both overlays can
 * compete for focus.
 *
 * Gameplay remains outside this shell. Three.js surfaces present canonical game
 * projections and issue commands; neither React nor Three.js may infer committed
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
	const cursorRef = useGameCursor(game);
	return (
		<main
			ref={cursorRef}
			className="relative isolate size-full min-h-0 min-w-0 cursor-none! [&_*]:cursor-none! overflow-hidden bg-[var(--ak-game-shell-background)] text-foreground outline-none"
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
