import { useNavigate, useParams } from "@tanstack/react-router";
import { Effect } from "effect";
import { useMemo } from "react";
import { useSettingsModel } from "~/application-settings/ui/useSettingsModel";
import { useGameEngine } from "~/game-presentation/ui/useGameEngine";

/** Settings admission remains pending until typed browser navigation actually settles. */
export const useHostedGameSettingsModel = (): useSettingsModel.Output => {
	const game = useGameEngine();
	const navigateFn = useNavigate({
		from: "/my/game/$packageId",
	});
	const params = useParams({
		from: "/my/game/$packageId",
	});
	const onBackFx = useMemo(
		() =>
			Effect.tryPromise({
				try: () =>
					navigateFn({
						to: "/my/game/$packageId/board",
						params,
						search: {},
					}),
				catch: (cause) => cause,
			}),
		[
			// A replacement Game revokes old Back callbacks even at the same package URL.
			game.committedTransitionAtom,
			navigateFn,
			params,
		],
	);
	return useSettingsModel({
		onBackFx,
		game,
	});
};
