import { useNavigate, useParams } from "@tanstack/react-router";
import { Effect } from "effect";
import { useCallback, useEffect, useRef } from "react";
import { useCheatAvailability } from "~/application-settings/ui/useCheatAvailability";
import { useCheatsModel } from "~/game-cheat/ui/useCheatsModel";
import { usePackageGameEngine } from "~/game-presentation/ui/useGameEngine";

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
	const model = useCheatsModel(game);
	const { available } = useCheatAvailability();
	const navigateFn = useNavigate({
		from: "/my/game/$packageId",
	});
	const { packageId } = useParams({
		from: "/my/game/$packageId",
	});
	const unavailableExitRequestedRef = useRef(false);
	const returnToBoardFn = useCallback(
		(replace: boolean) =>
			model.requestExitFn(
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
			),
		[
			model.requestExitFn,
			navigateFn,
			packageId,
		],
	);
	useEffect(() => {
		if (available) {
			unavailableExitRequestedRef.current = false;
			return;
		}
		if (model.blocked || unavailableExitRequestedRef.current) return;
		unavailableExitRequestedRef.current = true;
		returnToBoardFn(true);
	}, [
		available,
		model.blocked,
		returnToBoardFn,
	]);
	return {
		available,
		model,
		onBackFn: () => returnToBoardFn(false),
	};
};
