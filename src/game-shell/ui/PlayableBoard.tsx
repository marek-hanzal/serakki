import { createClientOnlyFn } from "@tanstack/react-start";
import { useCallback } from "react";

import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { CheatItemSpotlight } from "~/game-cheat/ui/CheatItemSpotlight";
import { useGameEngine } from "~/game-presentation/ui/useGameEngine";
import { BoardSurface } from "~/game-scene/ui/BoardSurface";
import { useGameSceneRuntime } from "~/game-scene/ui/useGameSceneRuntime";
import type { MainRuntime } from "~/game-scene/service/MainRuntime";

/** Shared Board gameplay leaf with its exact cheat presentation. */
export const PlayableBoard = createClientOnlyFn(
	({
		cheatAlwaysAvailable,
		edgePan,
		onBoardRuntimeReadyFn,
		reveal,
	}: {
		readonly cheatAlwaysAvailable?: boolean;
		readonly edgePan?: boolean;
		readonly onBoardRuntimeReadyFn?: (runtime: MainRuntime) => () => void;
		readonly reveal?: boolean;
	}) => {
		const game = useGameEngine();
		const { interaction } = useGameSceneRuntime();
		const cancelInteractionFn = useCallback(() => {
			RendererRuntime.runSync(interaction.cancelFx);
		}, [
			interaction.cancelFx,
		]);

		return (
			<>
				<div
					className="size-full min-h-0 min-w-0"
					data-ui="GameBoardLayout"
				>
					<BoardSurface
						edgePan={edgePan}
						reveal={reveal}
						onRuntimeReadyFn={onBoardRuntimeReadyFn}
					/>
				</div>
				<CheatItemSpotlight
					alwaysAvailable={cheatAlwaysAvailable}
					game={game}
					onBeforeOpenFn={cancelInteractionFn}
				/>
			</>
		);
	},
);
