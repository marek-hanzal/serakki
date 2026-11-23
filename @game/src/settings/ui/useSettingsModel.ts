import { GraphicsSettingsAtom } from "~/settings/atom/GraphicsSettingsAtom";
import type { GraphicsSettingsSchema } from "~/settings/schema/GraphicsSettingsSchema";
import { CursorSizeAtom } from "~/settings/atom/CursorSizeAtom";
import { setCursorSizeAtom } from "~/settings/atom/setCursorSizeAtom";
import { useRouter, useRouterState } from "@tanstack/react-router";
import { setGraphicsSettingAtom } from "~/settings/atom/setGraphicsSettingAtom";
import { RegistryContext, useAtom, useAtomSet, useAtomValue } from "@effect/atom-react";
import { Effect, Option } from "effect";
import { RendererRuntime } from "~/renderer/service/RendererRuntime";
import { NativeWindowMode } from "~/window-mode/service/NativeWindowMode";
import {
	useCallback,
	useContext,
	useEffect,
	useLayoutEffect,
	useMemo,
	type MouseEvent,
} from "react";
import { type WindowModeSchema } from "~electron/contract/window/WindowModeSchema";
import { WindowModeAtom } from "~/window-mode/atom/WindowModeAtom";
import { SettingsCommandAtom } from "~/settings/atom/SettingsCommandAtom";
import type { SettingsCommand } from "~/settings/type/SettingsCommand";
import { type SettingsCommandState } from "~/settings/type/SettingsCommandState";
import { type SoundSettings } from "~/settings/type/SoundSettings";
import { SoundSettingsAtom } from "~/settings/atom/SoundSettingsAtom";
import { setSoundVolumeAtom } from "~/settings/atom/setSoundVolumeAtom";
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
		readonly setSoundVolumeFn: (channel: keyof SoundSettings, volume: number) => void;
		/** Admits an application's own preference write while this view is current. */
		readonly runPreferenceFn: (
			command: Extract<
				SettingsCommand,
				{
					readonly action: "preference";
				}
			>,
		) => void;
	}
}

/** Owns every desktop application's settings commands and the one Escape lifecycle for the settings surface. */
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
		RendererRuntime.runSync(Effect.serviceOption(NativeWindowMode)),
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
				action: "preference",
				label: "Graphics",
				saved: false,
				runFx: (get) =>
					get.setResult(setGraphicsSettingAtom, {
						setting,
						enabled,
					}),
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
		runPreferenceFn: (command) => {
			if (!canActFn()) return;
			runCommandFn(command);
		},
	};
};
