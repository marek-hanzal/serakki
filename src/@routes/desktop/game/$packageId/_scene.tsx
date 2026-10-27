import { pauseDepartingGameFx } from "~/game-shell/fx/pauseDepartingGameFx";
import { RoutedGameMenu } from "~/game-menu/ui/RoutedGameMenu";
import { usePackageGameEngine } from "~/game-presentation/ui/usePackageGameEngine";
import { createFileRoute, Outlet } from "@tanstack/react-router";
import { createClientOnlyFn } from "@tanstack/react-start";

import { PlayableGameResources } from "~/game-shell/ui/PlayableGameResources";
import { GameShell } from "~/game-shell/ui/GameShell";

/**
 * Lifetime boundary for playable Board leaf. Exact-Game audio,
 * cheat admission, menu, Item Detail and renderer providers live here so leaf
 * navigation cannot recreate them or lose in-flight overlay/presentation state.
 * Host action routes intentionally sit outside this shell; Settings and Cheats stay local.
 */
export const Route = createFileRoute("/desktop/game/$packageId/_scene")({
	onLeave: ({ context }) => {
		void context.rendererRuntime.runPromise(pauseDepartingGameFx(context.gameEngine));
	},
	component: createClientOnlyFn(() => {
		const game = usePackageGameEngine();
		return (
			<PlayableGameResources>
				<GameShell menu={<RoutedGameMenu game={game} />}>
					<Outlet />
				</GameShell>
			</PlayableGameResources>
		);
	}),
});
