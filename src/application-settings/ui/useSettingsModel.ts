import { useAtom, useAtomSet, useAtomValue } from "@effect/atom-react";
import { Effect, Option } from "effect";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { WindowModePreferences } from "~/window-mode/service/WindowModePreferences";
import { useCallback, useEffect } from "react";

import type { WindowModeSchema } from "~electron/contract/window/WindowModeSchema";
import { WindowModeAtom } from "~/window-mode/atom/WindowModeAtom";
import { useCheatAvailability } from "~/application-settings/ui/useCheatAvailability";
import {
	SettingsCommandAtom,
	type SettingsCommandState,
} from "~/application-settings/atom/SettingsCommandAtom";
import type { SoundChannelSchema } from "~/application-settings/schema/SoundChannelSchema";
import type { SoundSettings } from "~/application-settings/type/SoundSettings";
import { SoundSettingsAtom } from "~/application-settings/atom/SoundSettingsAtom";
import { setSoundVolumeAtom } from "~/application-settings/atom/setSoundVolumeAtom";

export namespace useSettingsModel {
	export interface Output {
		readonly blocked: boolean;
		readonly cheatToolsAvailable: boolean;
		readonly status: SettingsCommandState;
		readonly sound: SoundSettings;
		readonly windowMode: WindowModeSchema.Type;
		readonly goBackFn: () => void;
		readonly selectWindowModeFn?: (mode: WindowModeSchema.Type) => void;
		readonly setCheatToolsAvailableFn: (available: boolean) => void;
		readonly setSoundVolumeFn: (channel: SoundChannelSchema.Type, volume: number) => void;
	}
}

/** Owns application settings commands and the one Escape lifecycle for the settings surface. */
export const useSettingsModel = ({
	onBackFx,
}: {
	readonly onBackFx: Effect.Effect<void, unknown, never>;
}): useSettingsModel.Output => {
	const cheatAvailability = useCheatAvailability();
	const windowModeAvailable = Option.isSome(
		RendererRuntime.runSync(Effect.serviceOption(WindowModePreferences)),
	);
	const windowMode = useAtomValue(WindowModeAtom);
	const sound = useAtomValue(SoundSettingsAtom);
	const setSoundVolumeFn = useAtomSet(setSoundVolumeAtom);
	const [commandState, runCommandFn] = useAtom(SettingsCommandAtom);
	const blocked = commandState.kind === "pending";
	const goBackFn = useCallback(() => {
		runCommandFn({
			action: "exit",
			runFx: onBackFx,
		});
	}, [
		onBackFx,
		runCommandFn,
	]);
	useEffect(() => {
		const onKeyDownFn = (event: KeyboardEvent) => {
			if (event.key !== "Escape" || blocked) return;
			event.preventDefault();
			goBackFn();
		};
		window.addEventListener("keydown", onKeyDownFn);
		return () => window.removeEventListener("keydown", onKeyDownFn);
	}, [
		blocked,
		goBackFn,
	]);

	return {
		blocked,
		cheatToolsAvailable: cheatAvailability.available,
		status: commandState,
		sound,
		windowMode,
		goBackFn,
		selectWindowModeFn: !windowModeAvailable
			? undefined
			: (mode: WindowModeSchema.Type) => {
					runCommandFn({
						action: "window-mode",
						mode,
					});
				},
		setCheatToolsAvailableFn: (available: boolean) => {
			runCommandFn({
				action: "cheat-tools",
				available,
			});
		},
		setSoundVolumeFn: (channel, volume) => {
			setSoundVolumeFn({
				channel,
				volume,
			});
		},
	};
};
