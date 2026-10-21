import { createFileRoute, redirect, useNavigate, useRouter } from "@tanstack/react-router";
import { createClientOnlyFn } from "@tanstack/react-start";
import { Effect } from "effect";
import * as Atom from "effect/reactivity/Atom";
import { useCallback, useEffect } from "react";

import { CheatAvailabilityAtom } from "~/application-settings/atom/CheatAvailabilityAtom";
import { awaitCheatAvailabilityFx } from "~/application-settings/fx/awaitCheatAvailabilityFx";
import { usePackageGameEngine } from "~/game-presentation/ui/usePackageGameEngine";
import { Cheats } from "~/game-cheat/ui/Cheats";
import { useCheatsController } from "~/game-cheat/ui/useCheatsController";
import type { useCheatsModel } from "~/game-cheat/ui/useCheatsModel";
import { PlayableGameResources } from "~/game-shell/ui/PlayableGameResources";

namespace useDesktopGameCheatsController {
	export interface Output {
		readonly available: boolean;
		readonly model: useCheatsModel.Model;
		readonly onBackFn: () => void;
	}
}

const useDesktopGameCheatsController = (): useDesktopGameCheatsController.Output => {
	const game = usePackageGameEngine();
	const router = useRouter();
	const navigateFn = useNavigate();
	const returnToBoardFx = useCallback(
		(replace: boolean) =>
			Effect.suspend(() => {
				if (!replace && router.history.canGoBack()) {
					return Effect.try({
						try: () => router.history.back(),
						catch: (error) => error,
					});
				}
				return Effect.tryPromise({
					try: () =>
						navigateFn({
							to: "/desktop/game/$packageId/board",
							params: {
								packageId: game.directory.packageId,
							},
							replace: true,
						}),
					catch: (error) => error,
				});
			}),
		[
			game.directory.packageId,
			navigateFn,
			router,
		],
	);
	const controller = useCheatsController({
		game,
		returnToBoardFx,
	});
	useEffect(() => {
		const onKeyDownFn = (event: KeyboardEvent) => {
			if (event.key !== "Escape" || event.defaultPrevented) return;
			event.preventDefault();
			controller.onBackFn();
		};
		window.addEventListener("keydown", onKeyDownFn);
		return () => window.removeEventListener("keydown", onKeyDownFn);
	}, [
		controller.onBackFn,
	]);
	return {
		available: controller.available,
		model: controller.model,
		onBackFn: controller.onBackFn,
	};
};

export const Route = createFileRoute("/desktop/game/$packageId/cheats")({
	beforeLoad: async ({ context, params }) => {
		await context.rendererRuntime.runPromise(awaitCheatAvailabilityFx);
		if (context.rendererRuntime.runSync(Atom.get(CheatAvailabilityAtom))) return;
		throw redirect({
			to: "/desktop/game/$packageId/board",
			params,
			replace: true,
		});
	},
	component: createClientOnlyFn(() => {
		const controller = useDesktopGameCheatsController();
		if (!controller.available) return null;
		return (
			<PlayableGameResources>
				<Cheats
					model={controller.model}
					onBackFn={controller.onBackFn}
				/>
			</PlayableGameResources>
		);
	}),
});
