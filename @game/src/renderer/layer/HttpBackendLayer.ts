import { PlayerPreferences } from "~/settings/service/PlayerPreferences";
import { createHttpPreferencesFx } from "~/settings/fx/createHttpPreferencesFx";
import { createPlayerPreferencesFx } from "~/settings/fx/createPlayerPreferencesFx";
import { Preferences } from "~/settings/service/Preferences";
import { InstalledGameLayer } from "~/installed-game/layer/InstalledGameLayer";
import { Effect, Layer } from "effect";
import { BackendConnection } from "~/client/service/BackendConnection";
import { GameDirectoryStorage } from "~/game-catalog/service/GameDirectoryStorage";
import { createHttpGameDirectoryStorageFx } from "~/game-catalog/fx/createHttpGameDirectoryStorageFx";
import { GameDirectoryCatalog } from "~/game-catalog/service/GameDirectoryCatalog";
import { createGameDirectoryCatalogFx } from "~/game-catalog/fx/createGameDirectoryCatalogFx";
import { GameSaveStorage } from "~/game-persistence/service/GameSaveStorage";
import { createHttpGameSaveStorageFx } from "~/game-persistence/fx/createHttpGameSaveStorageFx";
import { RendererRuntime } from "~/renderer/service/RendererRuntime";

/** Native renderer data uses the admitted local HTTP connection. */
export const HttpBackendLayer = Layer.unwrap(
	Effect.gen(function* () {
		const connection = yield* BackendConnection;
		// One ordered client serves Game's player preferences and their shared core.
		const preferencesLayer = Layer.effect(Preferences, PlayerPreferences).pipe(
			Layer.provideMerge(
				Layer.effect(
					PlayerPreferences,
					createHttpPreferencesFx(connection).pipe(
						Effect.flatMap(createPlayerPreferencesFx),
					),
				),
			),
		);
		const dataLayer = Layer.mergeAll(
			preferencesLayer,
			Layer.effect(GameDirectoryStorage, createHttpGameDirectoryStorageFx(connection)),
			Layer.effect(GameSaveStorage, createHttpGameSaveStorageFx(connection)),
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
