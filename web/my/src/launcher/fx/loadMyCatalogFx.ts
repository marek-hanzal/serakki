import { Effect, Result } from "effect";
import { listGamesFx } from "~/game-catalog/fx/listGamesFx";
import { readDefaultPackageIdFx } from "~/game-catalog/fx/readDefaultPackageIdFx";
import { GameSaveStorage } from "~/game-persistence/service/GameSaveStorage";
import { ProjectRepository } from "~/project-authoring/service/ProjectRepository";
import type { GameDirectoryDescriptor } from "~/game-catalog/type/GameDirectoryDescriptor";
import type { ProjectCandidate } from "~/project-authoring/schema/ProjectCandidateSchema";

export interface MyCatalog {
	readonly games: ReadonlyArray<GameDirectoryDescriptor>;
	readonly packageId: string | null;
	readonly saves: ReadonlyArray<GameSaveStorage.Slot>;
	readonly projects: ReadonlyArray<ProjectCandidate>;
	readonly projectError?: unknown;
	readonly gameError?: unknown;
	readonly saveError?: unknown;
}

/** Game, project and save reads settle independently; an unavailable collection cannot hide its peer. */
export const loadMyCatalogFx = Effect.gen(function* () {
	const repository = yield* ProjectRepository;
	const storage = yield* GameSaveStorage;
	const { games, projects } = yield* Effect.all(
		{
			games: Effect.result(listGamesFx()),
			projects: Effect.result(repository.listProjectsFx),
		},
		{
			concurrency: "unbounded",
		},
	);
	const availableGames = Result.isSuccess(games) ? games.success : [];
	const defaultPackage = yield* Effect.result(
		readDefaultPackageIdFx({
			candidates: availableGames,
		}),
	);
	const packageId = Result.isSuccess(defaultPackage) ? defaultPackage.success : null;
	let gameError: unknown;
	if (Result.isFailure(games)) gameError = games.failure;
	else if (Result.isFailure(defaultPackage)) gameError = defaultPackage.failure;
	const saves = yield* Effect.result(
		packageId === null
			? Effect.succeed([])
			: storage.listFx({
					packageId,
				}),
	);
	return {
		games: availableGames,
		gameError,
		packageId,
		saves: Result.isSuccess(saves) ? saves.success : [],
		projects: Result.isSuccess(projects) ? projects.success : [],
		projectError: Result.isFailure(projects) ? projects.failure : undefined,
		saveError: Result.isFailure(saves) ? saves.failure : undefined,
	} satisfies MyCatalog;
});
