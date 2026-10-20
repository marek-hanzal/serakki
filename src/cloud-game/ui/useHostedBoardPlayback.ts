import { useEffect } from "react";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { usePackageGameEngine } from "~/game-presentation/ui/usePackageGameEngine";
import { pauseDepartingGameFx } from "~/game-shell/fx/pauseDepartingGameFx";

/** Browser back/forward leaves the exact committed Board just like an explicit menu command. */
export const useHostedBoardPlayback = () => {
	const game = usePackageGameEngine();
	useEffect(
		() => () => {
			void RendererRuntime.runPromise(pauseDepartingGameFx(game));
		},
		[
			game,
		],
	);
};
