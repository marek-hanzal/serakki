import { type FilesystemGameDirectoryCatalog } from "~/game-catalog/service/FilesystemGameDirectoryCatalog";
import type { GameSaveStorage } from "~/game-persistence/service/GameSaveStorage";
import type { DiagnosticDelivery } from "~/diagnostics/service/DiagnosticDelivery";
import type { createPreferencesFx } from "~/settings/fx/createPreferencesFx";
import type { PlayerPreferencesSchema } from "~/settings/schema/PlayerPreferencesSchema";
import type { LocalBackend } from "~/server/service/LocalBackend";
import type { GameLocalBackendBrand } from "~/server/constant/GameLocalBackendBrand";

/** Game's player capabilities on top of the shared desktop backend. */
export interface GameLocalBackend extends LocalBackend {
	readonly [GameLocalBackendBrand]: true;
	readonly games: FilesystemGameDirectoryCatalog;
	readonly saves: GameSaveStorage;
	readonly diagnosticDelivery: DiagnosticDelivery;
	readonly preferences: createPreferencesFx.Output<PlayerPreferencesSchema.Type>;
}
