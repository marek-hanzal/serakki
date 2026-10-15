import { useNavigate, useParams } from "@tanstack/react-router";
import { Effect } from "effect";
import { useCheatsModel } from "~/game-cheat/ui/useCheatsModel";
import { usePackageGameEngine } from "~/game-presentation/ui/useGameEngine";

export namespace useHostedGameCheatsController {
	export interface Output {
		readonly model: useCheatsModel.Model;
		readonly onBackFn: () => void;
	}
}

/** Cheat command admission retains route exit until the typed navigation settles. */
export const useHostedGameCheatsController = (): useHostedGameCheatsController.Output => {
	const game = usePackageGameEngine();
	const model = useCheatsModel(game);
	const navigateFn = useNavigate();
	const params = useParams({
		from: "/$packageId",
	});
	return {
		model,
		onBackFn: () =>
			model.requestExitFn(
				Effect.tryPromise({
					try: () =>
						navigateFn({
							to: "/$packageId/",
							params,
							search: (previous) => previous,
						}),
					catch: (cause) => cause,
				}),
			),
	};
};
