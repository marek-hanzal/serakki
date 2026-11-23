import { pauseDepartingGameFx } from "~/game-shell/fx/pauseDepartingGameFx";
import { RoutedGameMenu } from "~/game-menu/ui/RoutedGameMenu";
import { usePackageGameEngine } from "~/game-presentation/ui/usePackageGameEngine";
import { createFileRoute, Outlet } from "@tanstack/react-router";
import { createClientOnlyFn } from "@tanstack/react-start";
import { Effect } from "effect";
import { useCallback } from "react";

import { PackageAudio } from "~/game-audio/service/PackageAudio";
import { GameAudio } from "~/game-audio/ui/GameAudio";
import { PlayableGameShell } from "~/game-shell/ui/PlayableGameShell";

/**
 * Lifetime boundary for playable Board leaf. Exact-Game audio, menu, Item Detail
 * and renderer providers live here so leaf navigation cannot recreate them or
 * lose in-flight overlay/presentation state.
 * Host action routes intentionally sit outside this shell; Settings stays local.
 */
export const Route = createFileRoute("/_app/game/$packageId/_scene")({
	onLeave: ({ context }) => {
		void context.rendererRuntime.runPromise(pauseDepartingGameFx(context.gameEngineResource.game));
	},
	component: createClientOnlyFn(() => {
		const game = usePackageGameEngine();
		const { directory } = game;
		// The mixer identity keys the audio session; installed Games borrow native package playback.
		const acquireAudioFx = useCallback(
			() => PackageAudio.pipe(Effect.flatMap((audio) => audio.acquireFx(directory))),
			[
				directory,
			],
		);
		return (
			<GameAudio acquireFx={acquireAudioFx}>
				<PlayableGameShell
					menu={<RoutedGameMenu game={game} />}
					routePresentation="fullscreen"
					sceneViewTransitionName="serakki-game-board"
				>
					<Outlet />
				</PlayableGameShell>
			</GameAudio>
		);
	}),
});
