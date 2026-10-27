import { Effect, Option } from "effect";
import { useCallback, useMemo } from "react";
import { DeveloperMode } from "~/application-runtime/service/DeveloperMode";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { useSettingsModel } from "~/application-settings/ui/useSettingsModel";
import type { Game } from "~/installed-game/type/Game";

export namespace useGameMenuSettingsController {
	export interface Props {
		readonly game: Game;
		readonly onCloseFn: () => boolean;
	}

	export interface Output {
		readonly developerMode: boolean;
		readonly model: useSettingsModel.Output;
		readonly onCloseFn: () => void;
	}
}

/** Binds the exact paused Game's settings card; accepted commands remain with the shared model. */
export const useGameMenuSettingsController = ({
	game,
	onCloseFn,
}: useGameMenuSettingsController.Props): useGameMenuSettingsController.Output => {
	const developerMode = Option.getOrElse(
		RendererRuntime.runSync(Effect.serviceOption(DeveloperMode)),
		() => false,
	);
	const onBackFx = useMemo(
		() => Effect.sync(onCloseFn).pipe(Effect.asVoid),
		[
			onCloseFn,
		],
	);
	const model = useSettingsModel({
		game,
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
