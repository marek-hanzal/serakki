import { SimpleModePreferenceAtom } from "~/application-settings/atom/SimpleModePreferenceAtom";
import { GraphicsSettingsAtom } from "~/application-settings/atom/GraphicsSettingsAtom";
import type { GraphicsSettingsSchema } from "~/application-settings/schema/GraphicsSettingsSchema";
import type { PlayableGame } from "~/playable-game/type/PlayableGame";
import type { GameLanguageSchema } from "~/game-language/schema/GameLanguageSchema";
import { GameLanguageAtom } from "~/game-language/atom/GameLanguageAtom";
import { CursorSizeAtom } from "~/application-settings/atom/CursorSizeAtom";
import { setCursorSizeAtom } from "~/application-settings/atom/setCursorSizeAtom";
import { useRouter, useRouterState } from "@tanstack/react-router";
import { RegistryContext, useAtom, useAtomSet, useAtomValue } from "@effect/atom-react";
import { Effect, Option } from "effect";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { WindowModePreferences } from "~/window-mode/service/WindowModePreferences";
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
import { useCheatAvailability } from "~/application-settings/ui/useCheatAvailability";
import { SettingsCommandAtom } from "~/application-settings/atom/SettingsCommandAtom";
import { type SettingsCommandState } from "~/application-settings/type/SettingsCommandState";
import { type SoundChannelSchema } from "~/application-settings/schema/SoundChannelSchema";
import { type SoundSettings } from "~/application-settings/type/SoundSettings";
import { SoundSettingsAtom } from "~/application-settings/atom/SoundSettingsAtom";
import { setSoundVolumeAtom } from "~/application-settings/atom/setSoundVolumeAtom";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import { TutorialSeenAtom } from "~/game-onboarding/atom/TutorialSeenAtom";
export namespace useSettingsModel {
	export interface Output {
		readonly game?: PlayableGame;
		readonly blocked: boolean;
		readonly graphics: GraphicsSettingsSchema.Type;
		readonly setGraphicsSettingFn: (
			setting: keyof GraphicsSettingsSchema.Type,
			enabled: boolean,
		) => void;
		readonly gameLanguage: GameLanguageSchema.Type;
		readonly cursorSize: number;
		readonly setCursorSizeFn: (size: number) => void;
		readonly setGameLanguageFn: (language: GameLanguageSchema.Type) => void;
		readonly cheatToolsAvailable: boolean;
		readonly simpleModePreference: AsyncResult.AsyncResult<boolean, unknown>;
		readonly setSimpleModePreferenceFn: (enabled: boolean) => void;
		readonly tutorialSeen: AsyncResult.AsyncResult<boolean, unknown>;
		readonly setTutorialSeenFn: (seen: boolean) => void;
		readonly status: SettingsCommandState;
		readonly sound: SoundSettings;
		readonly windowMode: WindowModeSchema.Type;
		readonly goBackFn: () => void;
		readonly onSectionClickFn: (event: MouseEvent<HTMLAnchorElement>) => void;
		readonly selectWindowModeFn?: (mode: WindowModeSchema.Type) => void;
		readonly setCheatToolsAvailableFn: (available: boolean) => void;
		readonly setSoundVolumeFn: (channel: SoundChannelSchema.Type, volume: number) => void;
	}
}

/** Owns application settings commands and the one Escape lifecycle for the settings surface. */
export const useSettingsModel = ({
	onBackFx,
	game,
}: {
	readonly game?: PlayableGame;
	/** A true host acknowledgement retires this exact view before accepted exit settlement. */
	readonly onBackFx: Effect.Effect<void | boolean, unknown, never>;
}): useSettingsModel.Output => {
	const registry = useContext(RegistryContext);
	const router = useRouter();
	const navigationPending = useRouterState({
		select: (state) => state.status === "pending",
	});
	const cheatAvailability = useCheatAvailability();
	const windowModeAvailable = Option.isSome(
		RendererRuntime.runSync(Effect.serviceOption(WindowModePreferences)),
	);
	const windowMode = useAtomValue(WindowModeAtom);
	const sound = useAtomValue(SoundSettingsAtom);
	const graphics = useAtomValue(GraphicsSettingsAtom);
	const gameLanguage = useAtomValue(GameLanguageAtom);
	const cursorSize = useAtomValue(CursorSizeAtom);
	const tutorialSeen = useAtomValue(TutorialSeenAtom);
	const simpleModePreference = useAtomValue(SimpleModePreferenceAtom);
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
		game,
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
		gameLanguage,
		setGameLanguageFn: (language) => {
			if (!canActFn()) return;
			runCommandFn({
				action: "game-language",
				language,
			});
		},
		cheatToolsAvailable: cheatAvailability.available,
		simpleModePreference,
		setSimpleModePreferenceFn: (enabled) => {
			const current = registry.get(SimpleModePreferenceAtom);
			if (!canActFn() || !AsyncResult.isSuccess(current) || current.waiting) return;
			runCommandFn({
				action: "simple-mode",
				enabled,
			});
		},
		tutorialSeen,
		setTutorialSeenFn: (seen) => {
			const current = registry.get(TutorialSeenAtom);
			if (!canActFn() || !AsyncResult.isSuccess(current) || current.waiting) return;
			runCommandFn({
				action: "tutorial",
				seen,
			});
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
		setCheatToolsAvailableFn: (available: boolean) => {
			if (!canActFn()) return;
			runCommandFn({
				action: "cheat-tools",
				available,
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
