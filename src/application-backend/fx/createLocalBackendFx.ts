import { Effect } from "effect";
import { type LocalBackend } from "~/application-backend/service/LocalBackend";
import { type ApplicationBackend } from "~/application-backend/service/ApplicationBackend";
import { type StudioProjectServiceOwnership } from "~/project-authoring/service/StudioProjectServiceOwnership";
import { type GameSaveStorage } from "~/game-persistence/service/GameSaveStorage";
/** Electron composes native capabilities once; Start borrows their process lifetime. */
export const createLocalBackendFx = Effect.fn("createLocalBackendFx")(
	(input: {
		readonly clients: LocalBackend["clients"];
		readonly games: LocalBackend["games"];
		readonly saves: GameSaveStorage;
		readonly studioProjects: StudioProjectServiceOwnership;
		readonly releaseClientFn: LocalBackend["releaseClientFn"];
		readonly runPromiseFn: LocalBackend["runPromiseFn"];
		readonly preferences: Pick<
			ApplicationBackend,
			| "appearancePreferences"
			| "cheatPreferences"
			| "simpleModePreferences"
			| "graphicsPreferences"
			| "soundPreferences"
			| "gameLanguagePreferences"
			| "gameOnboardingPreferences"
			| "cursorSizePreferences"
			| "launcherPreferences"
		>;
		readonly diagnosticsBackend: Pick<ApplicationBackend, "diagnostics" | "writeIncidentFx">;
		readonly projectBackend: LocalBackend["projectBackend"];
		readonly localStudio: Pick<LocalBackend, "mcpFetchFn" | "mcpBackend">;
	}) =>
		Effect.sync(
			(): LocalBackend => ({
				clients: input.clients,
				games: input.games,
				projectBackend: input.projectBackend,
				mcpBackend: input.localStudio.mcpBackend,
				mcpFetchFn: input.localStudio.mcpFetchFn,
				releaseClientFn: input.releaseClientFn,
				runPromiseFn: input.runPromiseFn,
				backend: {
					games: input.games,
					saves: input.saves,
					studioProjects: input.studioProjects,
					projectBackend: input.projectBackend,
					...input.preferences,
					...input.diagnosticsBackend,
				},
			}),
		),
);
