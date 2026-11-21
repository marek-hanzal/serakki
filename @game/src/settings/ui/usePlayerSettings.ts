import { RegistryContext, useAtomValue } from "@effect/atom-react";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import { useContext } from "react";
import { GameLanguageAtom } from "~/game-language/atom/GameLanguageAtom";
import { setGameLanguageAtom } from "~/game-language/atom/setGameLanguageAtom";
import type { GameLanguageSchema } from "~/game-language/schema/GameLanguageSchema";
import { TutorialSeenAtom } from "~/game-onboarding/atom/TutorialSeenAtom";
import { setTutorialSeenAtom } from "~/game-onboarding/atom/setTutorialSeenAtom";
import { CheatAvailabilityAtom } from "~/settings/atom/CheatAvailabilityAtom";
import { SimpleModePreferenceAtom } from "~/settings/atom/SimpleModePreferenceAtom";
import { setCheatAvailabilityAtom } from "~/settings/atom/setCheatAvailabilityAtom";
import { setSimpleModePreferenceAtom } from "~/settings/atom/setSimpleModePreferenceAtom";
import { useModelContext } from "~/settings/ui/useModelContext";

export namespace usePlayerSettings {
	export interface Output {
		readonly gameLanguage: GameLanguageSchema.Type;
		readonly setGameLanguageFn: (language: GameLanguageSchema.Type) => void;
		readonly cheatToolsAvailable: boolean;
		readonly setCheatToolsAvailableFn: (available: boolean) => void;
		readonly simpleModePreference: boolean;
		readonly setSimpleModePreferenceFn: (enabled: boolean) => void;
		readonly tutorialSeen: AsyncResult.AsyncResult<boolean, unknown>;
		readonly setTutorialSeenFn: (seen: boolean) => void;
	}
}

/** Game's player preferences, admitted through the mounted Settings view's command order. */
export const usePlayerSettings = (): usePlayerSettings.Output => {
	const registry = useContext(RegistryContext);
	const { runPreferenceFn } = useModelContext();
	const gameLanguage = useAtomValue(GameLanguageAtom);
	const cheatToolsAvailable = useAtomValue(CheatAvailabilityAtom);
	const simpleModePreference = useAtomValue(SimpleModePreferenceAtom);
	const tutorialSeen = useAtomValue(TutorialSeenAtom);
	return {
		gameLanguage,
		setGameLanguageFn: (language) =>
			runPreferenceFn({
				action: "preference",
				label: "Language",
				saved: true,
				runFx: (get) => get.setResult(setGameLanguageAtom, language),
			}),
		cheatToolsAvailable,
		setCheatToolsAvailableFn: (available) =>
			runPreferenceFn({
				action: "preference",
				label: "Cheat tools",
				saved: false,
				runFx: (get) => get.setResult(setCheatAvailabilityAtom, available),
			}),
		simpleModePreference,
		setSimpleModePreferenceFn: (enabled) =>
			runPreferenceFn({
				action: "preference",
				label: "Simple mode",
				saved: false,
				runFx: (get) => get.setResult(setSimpleModePreferenceAtom, enabled),
			}),
		tutorialSeen,
		setTutorialSeenFn: (seen) => {
			const current = registry.get(TutorialSeenAtom);
			if (!AsyncResult.isSuccess(current) || current.waiting) return;
			runPreferenceFn({
				action: "preference",
				label: "Tutorial",
				saved: true,
				runFx: (get) => get.setResult(setTutorialSeenAtom, seen),
			});
		},
	};
};
