import { vi } from "vitest";
import { RendererLifecycle } from "~/application-runtime/service/RendererLifecycle";
import { IdleRendererLifecycle } from "~test/support/IdleRendererLifecycle";
import { createGameWorkerTransportFixtureFx } from "~test/game-worker/support/createGameWorkerTransportFixtureFx";
import { createTestRootContextFn } from "~test/application-shell/fn/createTestRootContextFn";
import type { ProjectPayloadSchema } from "~/project-authoring/schema/ProjectPayloadSchema";
import { readTestRendererApiFn } from "~test/support/readTestRendererApiFn";
import { ProjectResourceUrls } from "~/project-resource/service/ProjectResourceUrls";
import { createHttpProjectResourceUrlsFx } from "~/project-resource/fx/createHttpProjectResourceUrlsFx";
import { ApplicationDiagnostics } from "~/application-diagnostics/service/ApplicationDiagnostics";
import { createTestApplicationDiagnosticsFx } from "~test/support/fx/createTestApplicationDiagnosticsFx";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { createMemoryHistory, createRouter } from "@tanstack/react-router";
import { Deferred, Effect, Exit, Scope } from "effect";

import * as AtomRegistry from "effect/reactivity/AtomRegistry";
import { StudioProjectAtom } from "~/authoring-session/atom/StudioProjectAtom";
import { routeTree } from "~/_route";

import type { ProjectRepository } from "~/project-authoring/service/ProjectRepository";
import type { StudioBoardGame } from "~/studio-board/type/StudioBoardGame";
import type { StudioBoardGameResource } from "~/studio-board/service/StudioBoardGameResource";
import { createStudioBoardGameFx } from "~/studio-board/fx/createStudioBoardGameFx";
import { createStudioBoardGameResourceFx } from "~/studio-board/fx/createStudioBoardGameResourceFx";
import type { GameEngineResource } from "~/playable-game/type/GameEngineResource";
import { createGameEngineResourceFx } from "~/playable-game/fx/createGameEngineResourceFx";
import {
	studioTestResources,
	studioTestPayload,
} from "~test/project-authoring/support/studioTestPayload";
import { createTestRendererRuntime } from "~test/support/createTestRendererRuntime";
import { UnusedStudioProjectRepository } from "~test/support/UnusedStudioProjectRepository";

const scopes: Scope.Closeable[] = [];
const registries: AtomRegistry.AtomRegistry[] = [];
const runtimes: Array<ReturnType<typeof createTestRendererRuntime>["rendererRuntime"]> = [];

export const setUpStudioProjectRouteTest = () => {
	Object.defineProperty(window, "serakki", {
		configurable: true,
		value: {
			studio: {
				statusFn: () =>
					Promise.resolve({
						type: "ready" as const,
					}),
			},
			studioMcp: {
				activateFn: () =>
					Promise.resolve({
						type: "ready" as const,
						port: 32_310,
					}),
			},
		},
	});
};

export const tearDownStudioProjectRouteTest = async () => {
	for (const runtime of runtimes.splice(0)) await runtime.dispose();
	for (const scope of scopes.splice(0)) await Effect.runPromise(Scope.close(scope, Exit.void));
	vi.unstubAllGlobals();
	for (const registry of registries.splice(0)) registry.dispose();
	Reflect.deleteProperty(window, "serakki");
};

const createProject = (projectId: string, revision = 1): ProjectPayloadSchema.Type => ({
	projectId,
	title: studioTestPayload.config.meta.title,
	version: {
		major: 1,
		minor: 0,
	},
	createdAtMs: 1,
	updatedAtMs: revision,
	revision,
	config: prepareGameConfigFn({
		...studioTestPayload.config,
		meta: {
			...studioTestPayload.config.meta,
			id: projectId,
		},
	}),
	resources: studioTestResources,
});

const createRepository = (
	projects: ReadonlyMap<string, ProjectPayloadSchema.Type>,
	readRequests: string[],
): ProjectRepository.Service => ({
	...UnusedStudioProjectRepository,
	awaitIdleFx: Effect.void,
	createProjectFx: () => Effect.die("Unexpected createProjectFx call."),
	listProjectsFx: Effect.succeed([]),
	readProjectFx: (projectId) =>
		Effect.sync(() => {
			readRequests.push(projectId);
			return projects.get(projectId) ?? null;
		}),
	replaceConfigFx: () => Effect.die("Unexpected replaceConfigFx call."),
	replaceResourceFx: () => Effect.die("Unexpected replaceResourceFx call."),
	deleteItemFx: () => Effect.die("Unexpected deleteItemFx call."),
	upsertItemFx: () => Effect.die("Unexpected upsertItemFx call."),
});

export const createStudioProjectRouteHarness = async () => {
	const scope = Effect.runSync(Scope.make());
	scopes.push(scope);
	const transport = await Effect.runPromise(
		createGameWorkerTransportFixtureFx().pipe(Scope.provide(scope)),
	);
	vi.stubGlobal("Worker", transport.Worker);
	const projectA = createProject("project-a");
	const projectB = createProject("project-b");
	const projects = new Map([
		[
			projectA.projectId,
			projectA,
		],
		[
			projectB.projectId,
			projectB,
		],
	]);
	const releaseProjectA = Effect.runSync(Deferred.make<void>());
	const events: string[] = [];
	const syncRequests: string[] = [];
	const readRequests: string[] = [];
	const owner = await Effect.runPromise(
		createStudioBoardGameResourceFx({
			createResourceFx: (project) =>
				Effect.gen(function* () {
					events.push(`create-${project.projectId}-r${project.revision}`);
					const game = yield* createStudioBoardGameFx({
						project,
					}).pipe(
						Effect.provideService(RendererLifecycle, IdleRendererLifecycle),
						Effect.provideService(
							ProjectResourceUrls,
							Effect.runSync(
								createHttpProjectResourceUrlsFx({
									baseUrl: "http://localhost/api",
								}),
							),
						),
						Effect.provideService(
							ApplicationDiagnostics,
							Effect.runSync(
								createTestApplicationDiagnosticsFx(() =>
									typeof window === "undefined"
										? undefined
										: readTestRendererApiFn()?.diagnostics,
								),
							),
						),
					);
					const resource = yield* createGameEngineResourceFx(game);
					const disposeWithoutSaveFx = Effect.gen(function* () {
						events.push(`release-start-${project.projectId}-r${project.revision}`);
						if (project.projectId === projectA.projectId) {
							yield* Deferred.await(releaseProjectA);
						}
						yield* game.disposeWithoutSaveFx;
						events.push(`release-end-${project.projectId}-r${project.revision}`);
					});
					return {
						...resource,
						game: {
							...resource.game,
							disposeFx: disposeWithoutSaveFx,
							disposeWithoutSaveFx,
						},
					} satisfies GameEngineResource<StudioBoardGame>;
				}),
		}).pipe(
			Effect.provideService(RendererLifecycle, IdleRendererLifecycle),
			Effect.provideService(
				ProjectResourceUrls,
				Effect.runSync(
					createHttpProjectResourceUrlsFx({
						baseUrl: "http://localhost/api",
					}),
				),
			),
			Effect.provideService(
				ApplicationDiagnostics,
				Effect.runSync(
					createTestApplicationDiagnosticsFx(() =>
						typeof window === "undefined"
							? undefined
							: readTestRendererApiFn()?.diagnostics,
					),
				),
			),
		),
	);
	const trackedOwner: StudioBoardGameResource = {
		...owner,
		syncFx: (project) =>
			Effect.sync(() => {
				syncRequests.push(`${project.projectId}-r${project.revision}`);
			}).pipe(Effect.andThen(owner.syncFx(project))),
	};
	const { rendererRuntime, atomRegistry } = createTestRendererRuntime({
		createResourceFx: () => Effect.die("Unexpected package Game acquisition."),
		studioProjectRepository: createRepository(projects, readRequests),
		studioBoardGameResource: trackedOwner,
	});
	runtimes.push(rendererRuntime);
	registries.push(atomRegistry);
	// Production StudioProjectProvider retains this projection across lazy tool navigation.
	atomRegistry.mount(StudioProjectAtom(projectA.projectId));
	const router = createRouter({
		routeTree,
		isServer: false,
		context: createTestRootContextFn({
			rendererRuntime,
		}),
		history: createMemoryHistory({
			initialEntries: [
				"/desktop/studio/project-a/board",
			],
		}),
	});

	return {
		events,
		owner: trackedOwner,
		projectA,
		setProject: (project: ProjectPayloadSchema.Type) =>
			projects.set(project.projectId, project),
		removeProject: (projectId: string) => projects.delete(projectId),
		readRequests,
		releaseProjectA,
		rendererRuntime,
		router,
		syncRequests,
	};
};
