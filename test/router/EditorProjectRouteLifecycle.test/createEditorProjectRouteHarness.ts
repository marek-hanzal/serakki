import { createTestRootContextFn } from "~test/application-shell/fn/createTestRootContextFn";
import type { ProjectPayloadSchema } from "~/project-authoring/schema/ProjectPayloadSchema";
import { readTestRendererApiFn } from "~test/support/readTestRendererApiFn";
import { ProjectResourceUrls } from "~/project-resource/service/ProjectResourceUrls";
import { createHttpProjectResourceUrlsFx } from "~/project-resource/fx/createHttpProjectResourceUrlsFx";
import { ApplicationDiagnostics } from "~/application-diagnostics/service/ApplicationDiagnostics";
import { createTestApplicationDiagnosticsFx } from "~test/support/fx/createTestApplicationDiagnosticsFx";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { createMemoryHistory, createRouter } from "@tanstack/react-router";
import { Deferred, Effect } from "effect";

import * as AtomRegistry from "effect/reactivity/AtomRegistry";
import { EditorProjectAtom } from "~/authoring-session/atom/EditorProjectAtom";
import { routeTree } from "~/_route";

import type { ProjectRepositoryService } from "~/project-authoring/service/ProjectRepository";
import type { EditorBoardGame } from "~/editor-board/type/EditorBoardGame";
import type { EditorBoardGameResource } from "~/editor-board/service/EditorBoardGameResource";
import { createEditorBoardGameFx } from "~/editor-board/fx/createEditorBoardGameFx";
import { createEditorBoardGameResourceFx } from "~/editor-board/fx/createEditorBoardGameResourceFx";
import type { GameEngineResource } from "~/playable-game/type/GameEngineResource";
import { createGameEngineResourceFx } from "~/playable-game/fx/createGameEngineResourceFx";
import {
	editorTestResources,
	editorTestPayload,
} from "~test/project-authoring/support/editorTestPayload";
import { createTestRendererRuntime } from "~test/support/createTestRendererRuntime";
import { UnusedEditorProjectRepository } from "~test/support/UnusedEditorProjectRepository";

const registries: AtomRegistry.AtomRegistry[] = [];
const runtimes: Array<ReturnType<typeof createTestRendererRuntime>["rendererRuntime"]> = [];

export const setUpEditorProjectRouteTest = () => {
	Object.defineProperty(window, "serakki", {
		configurable: true,
		value: {
			editor: {
				statusFn: () =>
					Promise.resolve({
						type: "ready" as const,
					}),
			},
			editorMcp: {
				activateFn: () =>
					Promise.resolve({
						type: "ready" as const,
						port: 32_310,
					}),
			},
		},
	});
};

export const tearDownEditorProjectRouteTest = async () => {
	for (const runtime of runtimes.splice(0)) await runtime.dispose();
	for (const registry of registries.splice(0)) registry.dispose();
	Reflect.deleteProperty(window, "serakki");
};

const createProject = (projectId: string, revision = 1): ProjectPayloadSchema.Type => ({
	projectId,
	title: editorTestPayload.config.meta.title,
	version: {
		major: 1,
		minor: 0,
	},
	createdAtMs: 1,
	updatedAtMs: revision,
	revision,
	config: prepareGameConfigFn({
		...editorTestPayload.config,
		meta: {
			...editorTestPayload.config.meta,
			id: projectId,
		},
	}),
	resources: editorTestResources,
});

const createRepository = (
	projects: ReadonlyMap<string, ProjectPayloadSchema.Type>,
	readRequests: string[],
): ProjectRepositoryService => ({
	...UnusedEditorProjectRepository,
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

export const createEditorProjectRouteHarness = async () => {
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
		createEditorBoardGameResourceFx({
			createResourceFx: (project) =>
				Effect.gen(function* () {
					events.push(`create-${project.projectId}-r${project.revision}`);
					const game = yield* createEditorBoardGameFx({
						project,
					}).pipe(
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
					} satisfies GameEngineResource<EditorBoardGame>;
				}),
		}).pipe(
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
	const trackedOwner: EditorBoardGameResource = {
		...owner,
		syncFx: (project) =>
			Effect.sync(() => {
				syncRequests.push(`${project.projectId}-r${project.revision}`);
			}).pipe(Effect.andThen(owner.syncFx(project))),
	};
	const { rendererRuntime, atomRegistry } = createTestRendererRuntime({
		createResourceFx: () => Effect.die("Unexpected package Game acquisition."),
		editorProjectRepository: createRepository(projects, readRequests),
		editorBoardGameResource: trackedOwner,
	});
	runtimes.push(rendererRuntime);
	registries.push(atomRegistry);
	// Production EditorProjectProvider retains this projection across lazy tool navigation.
	atomRegistry.mount(EditorProjectAtom(projectA.projectId));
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
