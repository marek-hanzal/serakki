import { RegistryContext, useAtom, useAtomSet, useAtomValue } from "@effect/atom-react";
import { useRouter, useRouterState } from "@tanstack/react-router";
import { Effect, Option } from "effect";
import {
	useCallback,
	useContext,
	useEffect,
	useLayoutEffect,
	useMemo,
	type MouseEvent,
} from "react";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { CursorSizeAtom } from "~/application-settings/atom/CursorSizeAtom";
import { GraphicsSettingsAtom } from "~/application-settings/atom/GraphicsSettingsAtom";
import { SoundSettingsAtom } from "~/application-settings/atom/SoundSettingsAtom";
import { setCursorSizeAtom } from "~studio/application-settings/atom/setCursorSizeAtom";
import { setSoundVolumeAtom } from "~studio/application-settings/atom/setSoundVolumeAtom";
import type { GraphicsSettingsSchema } from "~/application-settings/schema/GraphicsSettingsSchema";
import { type SoundChannelSchema } from "~/application-settings/schema/SoundChannelSchema";
import { type SoundSettings } from "~/application-settings/type/SoundSettings";
import { WindowModeAtom } from "~/window-mode/atom/WindowModeAtom";
import { WindowModePreferences } from "~/window-mode/service/WindowModePreferences";
import { type WindowModeSchema } from "~studio-electron/contract/window/WindowModeSchema";
import { SettingsCommandAtom } from "~studio/application-settings/atom/SettingsCommandAtom";
import { type SettingsCommandState } from "~studio/application-settings/type/SettingsCommandState";
export namespace useSettingsModel {
	export interface Output {
		readonly blocked: boolean;
		readonly graphics: GraphicsSettingsSchema.Type;
		readonly setGraphicsSettingFn: (
			setting: keyof GraphicsSettingsSchema.Type,
			enabled: boolean,
		) => void;
		readonly cursorSize: number;
		readonly setCursorSizeFn: (size: number) => void;
		readonly status: SettingsCommandState;
		readonly sound: SoundSettings;
		readonly windowMode: WindowModeSchema.Type;
		readonly goBackFn: () => void;
		readonly onSectionClickFn: (event: MouseEvent<HTMLAnchorElement>) => void;
		readonly selectWindowModeFn?: (mode: WindowModeSchema.Type) => void;
		readonly setSoundVolumeFn: (channel: SoundChannelSchema.Type, volume: number) => void;
	}
}

/** Owns application settings commands and the one Escape lifecycle for the settings surface. */
export const useSettingsModel = ({
	onBackFx,
}: {
	/** A true host acknowledgement retires this exact view before accepted exit settlement. */
	readonly onBackFx: Effect.Effect<void | boolean, unknown, never>;
}): useSettingsModel.Output => {
	const registry = useContext(RegistryContext);
	const router = useRouter();
	const navigationPending = useRouterState({
		select: (state) => state.status === "pending",
	});
	const windowModeAvailable = Option.isSome(
		RendererRuntime.runSync(Effect.serviceOption(WindowModePreferences)),
	);
	const windowMode = useAtomValue(WindowModeAtom);
	const sound = useAtomValue(SoundSettingsAtom);
	const graphics = useAtomValue(GraphicsSettingsAtom);
	const cursorSize = useAtomValue(CursorSizeAtom);
	const setCursorSizeFn = useAtomSet(setCursorSizeAtom);
	const setSoundVolumeFn = useAtomSet(setSoundVolumeAtom);
	const [commandState, runCommandFn] = useAtom(SettingsCommandAtom);
	const blocked = commandState.kind === "pending" || navigationPending;
	// View callbacks retire together; accepted commands remain registry-owned.
	const admission = useMemo(
		() => ({
			active: false,
		}),
		[
			onBackFx,
			router,
			runCommandFn,
		],
	);
	useLayoutEffect(() => {
		admission.active = true;
		return () => {
			admission.active = false;
		};
	}, [
		admission,
	]);
	const canActFn = useCallback(
		() => admission.active && router.state.status !== "pending",
		[
			admission,
			router,
		],
	);
	const goBackFn = useCallback(() => {
		if (!canActFn()) return;
		runCommandFn({
			action: "exit",
			runFx: onBackFx.pipe(
				Effect.tap((closed) =>
					Effect.sync(() => {
						if (closed === true) admission.active = false;
					}),
				),
				Effect.asVoid,
			),
		});
	}, [
		admission,
		canActFn,
		onBackFx,
		runCommandFn,
	]);
	useEffect(() => {
		const onKeyDownFn = (event: KeyboardEvent) => {
			if (event.key !== "Escape" || !canActFn()) return;
			if (registry.get(SettingsCommandAtom).kind === "pending") return;
			event.preventDefault();
			goBackFn();
		};
		window.addEventListener("keydown", onKeyDownFn);
		return () => window.removeEventListener("keydown", onKeyDownFn);
	}, [
		canActFn,
		goBackFn,
		registry,
	]);

	return {
		blocked,
		graphics,
		setGraphicsSettingFn: (setting, enabled) => {
			if (!canActFn()) return;
			runCommandFn({
				action: "graphics",
				setting,
				enabled,
			});
		},
		cursorSize,
		setCursorSizeFn: (size) => {
			if (!canActFn() || registry.get(SettingsCommandAtom).kind === "pending") return;
			setCursorSizeFn(size);
		},
		status: commandState,
		sound,
		windowMode,
		goBackFn,
		onSectionClickFn: (event) => {
			if (!canActFn() || registry.get(SettingsCommandAtom).kind === "pending")
				event.preventDefault();
		},
		selectWindowModeFn: !windowModeAvailable
			? undefined
			: (mode: WindowModeSchema.Type) => {
					if (!canActFn()) return;
					runCommandFn({
						action: "window-mode",
						mode,
					});
				},
		setSoundVolumeFn: (channel, volume) => {
			if (!canActFn() || registry.get(SettingsCommandAtom).kind === "pending") return;
			setSoundVolumeFn({
				channel,
				volume,
			});
		},
	};
};
