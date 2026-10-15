import { useNavigate, useParams } from "@tanstack/react-router";
import { Effect } from "effect";
import { useMemo } from "react";
import { useSettingsModel } from "~/application-settings/ui/useSettingsModel";

/** Settings admission remains pending until typed browser navigation actually settles. */
export const useHostedGameSettingsModel = (): useSettingsModel.Output => {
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
			navigateFn,
			params,
		],
	);
	return useSettingsModel({
		onBackFx,
	});
};
