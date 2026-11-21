import { Preferences } from "~/application-settings/service/Preferences";
import { createHttpPreferencesFx } from "~/application-settings/fx/createHttpPreferencesFx";
import { InstalledGameLayer } from "~/installed-game/layer/InstalledGameLayer";
import { Effect, Layer } from "effect";
import { BackendConnection } from "~/backend-connection/service/BackendConnection";
import { GameDirectoryStorage } from "~/game-catalog/service/GameDirectoryStorage";
import { createHttpGameDirectoryStorageFx } from "~/game-catalog/fx/createHttpGameDirectoryStorageFx";
import { GameDirectoryCatalog } from "~/game-catalog/service/GameDirectoryCatalog";
import { createGameDirectoryCatalogFx } from "~/game-catalog/fx/createGameDirectoryCatalogFx";
import { GameSaveStorage } from "~/game-persistence/service/GameSaveStorage";
import { createHttpGameSaveStorageFx } from "~/game-persistence/fx/createHttpGameSaveStorageFx";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";

/** Native renderer data uses the admitted local HTTP connection. */
export const HttpBackendLayer = Layer.unwrap(
	Effect.gen(function* () {
		const connection = yield* BackendConnection;
		const dataLayer = Layer.mergeAll(
			Layer.effect(Preferences, createHttpPreferencesFx(connection)),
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
