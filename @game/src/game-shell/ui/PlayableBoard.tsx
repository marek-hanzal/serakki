import { RegistryContext } from "@effect/atom-react";
import { createClientOnlyFn } from "@tanstack/react-start";
import { use, useCallback, useRef } from "react";

import { RendererRuntime } from "~/renderer/service/RendererRuntime";
import { CheatItemSpotlight } from "~/game-cheat/ui/CheatItemSpotlight";
import { useGameEngine } from "~/game-presentation/ui/useGameEngine";
import { BoardSurface } from "~/game-scene/ui/BoardSurface";
import { useGameSceneRuntime } from "~/game-scene/ui/useGameSceneRuntime";
import type { MainRuntime } from "~/game-scene/service/MainRuntime";
import { CheatAvailabilityAtom } from "~/settings/atom/CheatAvailabilityAtom";

/**
 * Shared Board gameplay leaf with the item Spotlight and drag Delete: player cheats behind the
 * Cheats preference unless `cheatsAlwaysAvailable` is set.
 */
export const PlayableBoard = createClientOnlyFn(
	({
		cheatsAlwaysAvailable,
		onBoardRuntimeReadyFn,
		reveal,
	}: {
		readonly cheatsAlwaysAvailable?: boolean;
		/** Observes this Board's ready runtime; the returned cleanup runs when that runtime retires. */
		readonly onBoardRuntimeReadyFn?: (runtime: MainRuntime) => () => void;
		readonly reveal?: boolean;
	}) => {
		const runtimeRef = useRef<MainRuntime | null>(null);
		const bindRuntimeFn = useCallback(
			(runtime: MainRuntime) => {
				runtimeRef.current = runtime;
				const unregisterFn = onBoardRuntimeReadyFn?.(runtime);
				return () => {
					if (runtimeRef.current === runtime) runtimeRef.current = null;
					unregisterFn?.();
				};
			},
			[
				onBoardRuntimeReadyFn,
			],
		);
		const readSpawnOriginFn = useCallback(() => {
			const runtime = runtimeRef.current;
			return runtime === null
				? null
				: RendererRuntime.runSync(runtime.readViewportCenterLocationFx);
		}, []);
		const registry = use(RegistryContext);
		const canRemoveItemsFn = useCallback(
			() => cheatsAlwaysAvailable === true || registry.get(CheatAvailabilityAtom),
			[
				cheatsAlwaysAvailable,
				registry,
			],
		);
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
						canRemoveItemsFn={canRemoveItemsFn}
						reveal={reveal}
						onRuntimeReadyFn={bindRuntimeFn}
					/>
				</div>
				<CheatItemSpotlight
					alwaysAvailable={cheatsAlwaysAvailable}
					game={game}
					onBeforeOpenFn={cancelInteractionFn}
					readSpawnOriginFn={readSpawnOriginFn}
				/>
			</>
		);
	},
);
