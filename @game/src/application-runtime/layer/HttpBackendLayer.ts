import { SimpleModePreferences } from "~/application-settings/service/SimpleModePreferences";
import { GraphicsPreferences } from "~/application-settings/service/GraphicsPreferences";
import { createHttpGraphicsPreferencesFx } from "~/application-settings/fx/createHttpGraphicsPreferencesFx";
import { createHttpSimpleModePreferencesFx } from "~/application-settings/fx/createHttpSimpleModePreferencesFx";
import { GameLanguagePreferences } from "~/game-language/service/GameLanguagePreferences";
import { GameOnboardingPreferences } from "~/game-onboarding/service/GameOnboardingPreferences";
import { createHttpGameOnboardingPreferencesFx } from "~/game-onboarding/fx/createHttpGameOnboardingPreferencesFx";
import { CursorSizePreferences } from "~/application-settings/service/CursorSizePreferences";
import { createHttpCursorSizePreferencesFx } from "~/application-settings/fx/createHttpCursorSizePreferencesFx";
import { createHttpGameLanguagePreferencesFx } from "~/game-language/fx/createHttpGameLanguagePreferencesFx";
import { InstalledGameLayer } from "~/installed-game/layer/InstalledGameLayer";
import { Effect, Layer } from "effect";
import { BackendConnection } from "~/backend-connection/service/BackendConnection";
import { GameDirectoryStorage } from "~/game-catalog/service/GameDirectoryStorage";
import { createHttpGameDirectoryStorageFx } from "~/game-catalog/fx/createHttpGameDirectoryStorageFx";
import { GameDirectoryCatalog } from "~/game-catalog/service/GameDirectoryCatalog";
import { createGameDirectoryCatalogFx } from "~/game-catalog/fx/createGameDirectoryCatalogFx";
import { GameSaveStorage } from "~/game-persistence/service/GameSaveStorage";
import { createHttpGameSaveStorageFx } from "~/game-persistence/fx/createHttpGameSaveStorageFx";
import { LastPlayedPackage } from "~/installed-game/service/LastPlayedPackage";
import { createHttpLastPlayedPackageFx } from "~/installed-game/fx/createHttpLastPlayedPackageFx";
import { SoundPreferences } from "~/application-settings/service/SoundPreferences";
import { createHttpSoundPreferencesFx } from "~/application-settings/fx/createHttpSoundPreferencesFx";
import { CheatAvailabilityPreferences } from "~/application-settings/service/CheatAvailabilityPreferences";
import { createHttpCheatAvailabilityPreferencesFx } from "~/application-settings/fx/createHttpCheatAvailabilityPreferencesFx";
import { AppearanceAccentPreferences } from "~/application-settings/service/AppearanceAccentPreferences";
import { createHttpAppearanceAccentPreferencesFx } from "~/application-settings/fx/createHttpAppearanceAccentPreferencesFx";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";

/** Native renderer data uses the admitted local HTTP connection. */
export const HttpBackendLayer = Layer.unwrap(
	Effect.gen(function* () {
		const connection = yield* BackendConnection;
		const dataLayer = Layer.mergeAll(
			Layer.effect(GraphicsPreferences, createHttpGraphicsPreferencesFx(connection)),
			Layer.effect(SimpleModePreferences, createHttpSimpleModePreferencesFx(connection)),
			Layer.effect(
				GameOnboardingPreferences,
				createHttpGameOnboardingPreferencesFx(connection),
			),
			Layer.effect(CursorSizePreferences, createHttpCursorSizePreferencesFx(connection)),
			Layer.effect(GameLanguagePreferences, createHttpGameLanguagePreferencesFx(connection)),
			Layer.effect(GameDirectoryStorage, createHttpGameDirectoryStorageFx(connection)),
			Layer.effect(GameSaveStorage, createHttpGameSaveStorageFx(connection)),
			Layer.effect(LastPlayedPackage, createHttpLastPlayedPackageFx(connection)),
			Layer.effect(SoundPreferences, createHttpSoundPreferencesFx(connection)),
			Layer.effect(
				CheatAvailabilityPreferences,
				createHttpCheatAvailabilityPreferencesFx(connection),
			),
			Layer.effect(
				AppearanceAccentPreferences,
				createHttpAppearanceAccentPreferencesFx(connection),
			),
		);
		const installedLayer = InstalledGameLayer((effect) => RendererRuntime.runSync(effect)).pipe(
			Layer.provideMerge(dataLayer),
		);
		const catalogLayer = Layer.effect(
			GameDirectoryCatalog,
			createGameDirectoryCatalogFx(),
		).pipe(Layer.provideMerge(dataLayer));
		return Layer.mergeAll(dataLayer, installedLayer, catalogLayer);
	}),
);
