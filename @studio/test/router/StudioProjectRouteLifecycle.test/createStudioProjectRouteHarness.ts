import { vi } from "vitest";
import { RendererLifecycle } from "~/application-runtime/service/RendererLifecycle";
import { IdleRendererLifecycle } from "~test/support/IdleRendererLifecycle";
import { createGameWorkerTransportFixtureFx } from "~test/game-worker/support/createGameWorkerTransportFixtureFx";
import { createTestRootContextFn } from "~test/application-shell/fn/createTestRootContextFn";
import type { ProjectPayloadSchema } from "~studio/project-authoring/schema/ProjectPayloadSchema";
import { readTestRendererApiFn } from "~test/support/readTestRendererApiFn";
import { ProjectResourceUrls } from "~studio/project-resource/service/ProjectResourceUrls";
import { createHttpProjectResourceUrlsFx } from "~studio/project-resource/fx/createHttpProjectResourceUrlsFx";
import { ApplicationDiagnostics } from "~/application-diagnostics/service/ApplicationDiagnostics";
import { createTestApplicationDiagnosticsFx } from "~test/support/fx/createTestApplicationDiagnosticsFx";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { createMemoryHistory, createRouter } from "@tanstack/react-router";
import { Deferred, Effect, Exit, Scope } from "effect";

import * as AtomRegistry from "effect/reactivity/AtomRegistry";
import { StudioProjectAtom } from "~studio/authoring-session/atom/StudioProjectAtom";
import { routeTree } from "~studio/routeTree.gen";

import type { ProjectRepository } from "~studio/project-authoring/service/ProjectRepository";
import type { StudioBoardGameResource } from "~studio/studio-board/service/StudioBoardGameResource";
import { createStudioBoardGameResourceFx } from "~studio/studio-board/fx/createStudioBoardGameResourceFx";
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
	Object.defineProperty(window, "serakkiStudio", {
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
	Reflect.deleteProperty(window, "serakkiStudio");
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
	awaitProjectIdleFx: () => Effect.void,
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
	const diagnostics = Effect.runSync(
		createTestApplicationDiagnosticsFx(() => readTestRendererApiFn()?.diagnostics),
	);
	let openingLease:
		| {
				project?: {
					readonly projectId: string;
					readonly revision: number;
				};
		  }
		| undefined;
	const urls = Effect.runSync(
		createHttpProjectResourceUrlsFx({
			baseUrl: "http://localhost/api",
		}),
	);
	const lifecycle: RendererLifecycle = {
		...IdleRendererLifecycle,
		subscribeSimulationPauseFx: (listenerFn) =>
			Effect.gen(function* () {
				const session = openingLease?.project;
				if (session === undefined)
					return yield* Effect.die("Board session was not diagnosed.");
				yield* IdleRendererLifecycle.subscribeSimulationPauseFx(listenerFn);
				yield* Effect.addFinalizer(() =>
					Effect.sync(() => {
						events.push(`release-start-${session.projectId}-r${session.revision}`);
					}).pipe(
						Effect.andThen(
							session.projectId === projectA.projectId
								? Deferred.await(releaseProjectA)
								: Effect.void,
						),
					),
				);
			}),
	};
	const owner = await Effect.runPromise(
		createStudioBoardGameResourceFx().pipe(
			Effect.provideService(RendererLifecycle, lifecycle),
			Effect.provideService(ProjectResourceUrls, {
				openSessionFx: (projectId) =>
					Effect.gen(function* () {
						const lease: NonNullable<typeof openingLease> = {};
						openingLease = lease;
						// Register first so this receipt follows the URL host's own release.
						yield* Effect.addFinalizer(() =>
							Effect.sync(() => {
								const project = lease.project;
								if (project !== undefined) {
									events.push(
										`release-end-${project.projectId}-r${project.revision}`,
									);
								}
							}),
						);
						return yield* urls.openSessionFx(projectId);
					}),
			}),
			Effect.provideService(ApplicationDiagnostics, {
				...diagnostics,
				writeDiagnosticRecordFx: (record) =>
					Effect.sync(() => {
						const projectId = record.data?.projectId;
						const revision = record.data?.projectRevision;
						if (
							record.event === "session-started" &&
							typeof projectId === "string" &&
							typeof revision === "number"
						) {
							if (openingLease === undefined)
								throw new Error(
									"Board session was started without opening a URL lease.",
								);
							openingLease.project = {
								projectId,
								revision,
							};
							events.push(`create-${projectId}-r${revision}`);
						}
					}).pipe(Effect.andThen(diagnostics.writeDiagnosticRecordFx(record))),
			}),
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
