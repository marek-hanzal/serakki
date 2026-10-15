import { Effect, Layer } from "effect";
import { BackendConnection } from "~/backend-connection/service/BackendConnection";
import { createBackendConnectionFx } from "~/backend-connection/fx/createBackendConnectionFx";
import { GameDirectoryStorage } from "~/game-catalog/service/GameDirectoryStorage";
import { createHttpGameDirectoryStorageFx } from "~/game-catalog/fx/createHttpGameDirectoryStorageFx";
import { GameSaveStorage } from "~/game-persistence/service/GameSaveStorage";
import { createHttpGameSaveStorageFx } from "~/game-persistence/fx/createHttpGameSaveStorageFx";
import { ProjectRepository } from "~/project-authoring/service/ProjectRepository";
import { createHttpProjectRepositoryFx } from "~/project-authoring/fx/createHttpProjectRepositoryFx";
import { ProjectWriteAdmission } from "~/project-authoring/service/ProjectWriteAdmission";
import { createProjectWriteAdmissionFx } from "~/project-authoring/fx/createProjectWriteAdmissionFx";

/** This document reads catalogs and creates projects; Game/Editor execution belongs to their documents. */
export const MyBackendLayer = (fetchFn: typeof fetch) =>
	Layer.mergeAll(
		Layer.effect(
			GameDirectoryStorage,
			Effect.flatMap(BackendConnection, createHttpGameDirectoryStorageFx),
		),
		Layer.effect(
			GameSaveStorage,
			Effect.flatMap(BackendConnection, createHttpGameSaveStorageFx),
		),
		Layer.effect(ProjectRepository, createHttpProjectRepositoryFx),
	).pipe(
		Layer.provide(Layer.effect(ProjectWriteAdmission, createProjectWriteAdmissionFx)),
		Layer.provide(
			Layer.effect(
				BackendConnection,
				createBackendConnectionFx({
					baseUrl: import.meta.env.VITE_SERAKKI_API_URL,
					fetchFn,
				}).pipe(Effect.orDie),
			),
		),
	);
