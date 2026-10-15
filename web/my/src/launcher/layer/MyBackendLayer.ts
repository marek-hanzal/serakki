import { Effect, Layer } from "effect";
import { BackendConnection } from "~/backend-connection/service/BackendConnection";
import { createRendererBackendConnectionFx } from "~/backend-connection/fx/createRendererBackendConnectionFx";
import { GameDirectoryStorage } from "~/game-catalog/service/GameDirectoryStorage";
import { createHttpGameDirectoryStorageFx } from "~/game-catalog/fx/createHttpGameDirectoryStorageFx";
import { GameSaveStorage } from "~/game-persistence/service/GameSaveStorage";
import { createHttpGameSaveStorageFx } from "~/game-persistence/fx/createHttpGameSaveStorageFx";
import { ProjectRepository } from "~/project-authoring/service/ProjectRepository";
import { createHttpProjectRepositoryFx } from "~/project-authoring/fx/createHttpProjectRepositoryFx";
import { ProjectWriteAdmission } from "~/project-authoring/service/ProjectWriteAdmission";
import { createProjectWriteAdmissionFx } from "~/project-authoring/fx/createProjectWriteAdmissionFx";

/** This document reads catalogs and creates projects; Game/Editor execution belongs to their documents. */
export const MyBackendLayer = Layer.mergeAll(
	Layer.effect(
		GameDirectoryStorage,
		Effect.flatMap(BackendConnection, createHttpGameDirectoryStorageFx),
	),
	Layer.effect(GameSaveStorage, Effect.flatMap(BackendConnection, createHttpGameSaveStorageFx)),
	Layer.effect(ProjectRepository, createHttpProjectRepositoryFx),
).pipe(
	Layer.provide(Layer.effect(ProjectWriteAdmission, createProjectWriteAdmissionFx)),
	Layer.provide(Layer.effect(BackendConnection, createRendererBackendConnectionFx())),
);
