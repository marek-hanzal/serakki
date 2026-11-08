import { Effect, Option } from "effect";
import { useCallback, useMemo } from "react";
import { DeveloperMode } from "~/application-runtime/service/DeveloperMode";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { useSettingsModel } from "~/application-settings/ui/useSettingsModel";

export namespace useGameMenuSettingsController {
	export interface Props {
		readonly onCloseFn: () => boolean;
	}

	export interface Output {
		readonly developerMode: boolean;
		readonly model: useSettingsModel.Output;
		readonly onCloseFn: () => void;
	}
}

/** Binds the paused Game Menu's global settings card; accepted commands remain with the shared model. */
export const useGameMenuSettingsController = ({
	onCloseFn,
}: useGameMenuSettingsController.Props): useGameMenuSettingsController.Output => {
	const developerMode = Option.getOrElse(
		RendererRuntime.runSync(Effect.serviceOption(DeveloperMode)),
		() => false,
	);
	const onBackFx = useMemo(
		() => Effect.sync(onCloseFn),
		[
			onCloseFn,
		],
	);
	const model = useSettingsModel({
		onBackFx,
	});
	const closeFn = useCallback(() => {
		if (!model.blocked) model.goBackFn();
	}, [
		model.blocked,
		model.goBackFn,
	]);
	return {
		developerMode,
		model,
		onCloseFn: closeFn,
	};
};
