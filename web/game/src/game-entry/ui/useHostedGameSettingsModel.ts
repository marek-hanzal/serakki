import { useNavigate, useParams } from "@tanstack/react-router";
import { Effect } from "effect";
import { useMemo } from "react";
import { useSettingsModel } from "~/application-settings/ui/useSettingsModel";

/** Settings admission remains pending until typed browser navigation actually settles. */
export const useHostedGameSettingsModel = (): useSettingsModel.Output => {
	const navigateFn = useNavigate();
	const params = useParams({
		from: "/$packageId",
	});
	const onBackFx = useMemo(
		() =>
			Effect.tryPromise({
				try: () =>
					navigateFn({
						to: "/$packageId/",
						params,
						search: (previous) => previous,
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
