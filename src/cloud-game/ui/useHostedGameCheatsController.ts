import { useNavigate, useParams } from "@tanstack/react-router";
import { Effect } from "effect";
import { useCallback } from "react";
import { useCheatsController } from "~/game-cheat/ui/useCheatsController";
import type { useCheatsModel } from "~/game-cheat/ui/useCheatsModel";
import { usePackageGameEngine } from "~/game-presentation/ui/usePackageGameEngine";

export namespace useHostedGameCheatsController {
	export interface Output {
		readonly available: boolean;
		readonly model: useCheatsModel.Model;
		readonly onBackFn: () => void;
	}
}

/** Admits hosted Cheat controls after document startup and settles commands before revocation. */
export const useHostedGameCheatsController = (): useHostedGameCheatsController.Output => {
	const game = usePackageGameEngine();
	const navigateFn = useNavigate({
		from: "/my/game/$packageId",
	});
	const { packageId } = useParams({
		from: "/my/game/$packageId",
	});
	const returnToBoardFx = useCallback(
		(replace: boolean) =>
			Effect.tryPromise({
				try: () =>
					navigateFn({
						to: "/my/game/$packageId/board",
						params: {
							packageId,
						},
						search: {},
						replace,
					}),
				catch: (cause) => cause,
			}),
		[
			navigateFn,
			packageId,
		],
	);
	const controller = useCheatsController({
		game,
		returnToBoardFx,
	});
	return {
		available: controller.available,
		model: controller.model,
		onBackFn: controller.onBackFn,
	};
};
