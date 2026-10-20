import { Effect } from "effect";
import { type LocalBackend } from "~/application-backend/service/LocalBackend";
import { type ApplicationBackend } from "~/application-backend/service/ApplicationBackend";
import { type EditorProjectServiceOwnership } from "~/project-authoring/service/EditorProjectServiceOwnership";
import { type GameSaveStorage } from "~/game-persistence/service/GameSaveStorage";
/** Electron composes native capabilities once; Start borrows their process lifetime. */
export const createLocalBackendFx = Effect.fn("createLocalBackendFx")(
	(input: {
		readonly clients: LocalBackend["clients"];
		readonly games: LocalBackend["games"];
		readonly saves: GameSaveStorage;
		readonly editorProjects: EditorProjectServiceOwnership;
		readonly releaseClientFn: LocalBackend["releaseClientFn"];
		readonly runPromiseFn: LocalBackend["runPromiseFn"];
		readonly preferences: Pick<
			ApplicationBackend,
			| "appearancePreferences"
			| "cheatPreferences"
			| "soundPreferences"
			| "launcherPreferences"
		>;
		readonly diagnosticsBackend: Pick<ApplicationBackend, "diagnostics" | "writeIncidentFx">;
		readonly projectBackend: LocalBackend["projectBackend"];
		readonly localEditor: Pick<LocalBackend, "mcpFetchFn" | "mcpBackend">;
	}) =>
		Effect.sync(
			(): LocalBackend => ({
				clients: input.clients,
				games: input.games,
				projectBackend: input.projectBackend,
				mcpBackend: input.localEditor.mcpBackend,
				mcpFetchFn: input.localEditor.mcpFetchFn,
				releaseClientFn: input.releaseClientFn,
				runPromiseFn: input.runPromiseFn,
				backend: {
					games: input.games,
					saves: input.saves,
					editorProjects: input.editorProjects,
					projectBackend: input.projectBackend,
					...input.preferences,
					...input.diagnosticsBackend,
				},
			}),
		),
);
