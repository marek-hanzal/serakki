import { Cause, Deferred, Effect, Exit, Layer, Scope } from "effect";
import { vi } from "vitest";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";

import { ApplicationDiagnostics } from "~/application-diagnostics/service/ApplicationDiagnostics";
import { createClientStudioMcpRequestBridgeFx } from "~studio/authoring-mcp/fx/createClientStudioMcpRequestBridgeFx";
import type { StudioMcpRequestTransport } from "~studio/authoring-mcp/service/StudioMcpRequestTransport";
import { createStudioBoardGameResourceFx } from "~studio/studio-board/fx/createStudioBoardGameResourceFx";
import { RendererLifecycle } from "~/application-runtime/service/RendererLifecycle";
import { IdleRendererLifecycle } from "~test/support/IdleRendererLifecycle";
import { createGameWorkerTransportFixtureFx } from "~test/game-worker/support/createGameWorkerTransportFixtureFx";
import { ProjectRepository } from "~studio/project-authoring/service/ProjectRepository";
import { ProjectResourceUrls } from "~studio/project-resource/service/ProjectResourceUrls";
import { failedCreationProject as project } from "~test/studio-board/fx/createStudioBoardGameResourceFx.release.test/failedCreationProject";
import { UnusedStudioProjectRepository } from "~test/support/UnusedStudioProjectRepository";

export const createFixtureFn = async (
	readGate?: Deferred.Deferred<void>,
	router?: createClientStudioMcpRequestBridgeFx.Props["router"],
) => {
	const scope = Effect.runSync(Scope.make());
	const transport = await Effect.runPromise(
		createGameWorkerTransportFixtureFx().pipe(Scope.provide(scope)),
	);
	vi.stubGlobal("Worker", transport.Worker);
	let blocked = false;
	const registry = AtomRegistry.make();
	const readProjectFx = vi.fn(() =>
		(readGate ? Deferred.await(readGate) : Effect.void).pipe(Effect.as(project)),
	);
	const routerState = {
		status: "idle",
		matches: [
			"/desktop/studio/$projectId",
			"/desktop/studio/$projectId/board",
		].map((routeId) => ({
			routeId,
			params: {
				projectId: project.projectId,
			},
			status: "success",
		})),
	};
	const owner = await Effect.runPromise(
		createStudioBoardGameResourceFx().pipe(
			Effect.provide(
				Layer.mergeAll(
					Layer.succeed(ApplicationDiagnostics, {
						writeApplicationLogFx: () => Effect.void,
						writeDiagnosticRecordFx: () => Effect.void,
					}),
					Layer.succeed(ProjectResourceUrls, {
						openSessionFx: () =>
							Effect.succeed({
								readUrlFn: () => "test:board",
							}),
					}),
					Layer.succeed(RendererLifecycle, IdleRendererLifecycle),
				),
			),
		),
	);
	await Effect.runPromise(owner.syncFx(project));
	const onRequestFn = vi.fn<StudioMcpRequestTransport["onRequestFn"]>(() => () => undefined);
	const onRequestCancelFn = vi.fn<StudioMcpRequestTransport["onRequestCancelFn"]>(
		() => () => undefined,
	);
	const respondRequestFn = vi.fn<StudioMcpRequestTransport["respondRequestFn"]>();
	const causes: Cause.Cause<unknown>[] = [];
	const bridge = await Effect.runPromise(
		createClientStudioMcpRequestBridgeFx({
			owner,
			api: {
				onRequestFn,
				onRequestCancelFn,
				respondRequestFn,
			},
			unsavedChanges: {
				requestLeaveFn: async () => true,
			},
			writeAdmission: {
				isNavigationBlockedFn: () => blocked,
			},
			router: router ?? {
				state: routerState,
				navigate: async () => {
					throw new Error("Board already open.");
				},
			},
			refreshProjectFn: async () => {
				throw new Error("No Refresh expected.");
			},
			runEffectFn: (effect, options) =>
				Effect.runPromise(
					effect.pipe(
						Effect.provideService(AtomRegistry.AtomRegistry, registry),
						Effect.onError((cause) =>
							Effect.sync(() => {
								causes.push(cause);
							}),
						),
						Effect.provideService(ProjectRepository, {
							...UnusedStudioProjectRepository,
							awaitIdleFx: Effect.die("Unexpected idle wait."),
							createProjectFx: () => Effect.die("Unexpected create."),
							deleteItemFx: () => Effect.die("Unexpected delete."),
							listProjectsFx: Effect.die("Unexpected list."),
							readProjectFx,
							replaceConfigFx: () => Effect.die("Unexpected write."),
							replaceResourceFx: () => Effect.die("Unexpected write."),
							upsertItemFx: () => Effect.die("Unexpected write."),
						}),
					),
					options,
				),
		}),
	);
	const requestFn = onRequestFn.mock.calls[0]?.[0];
	const cancelFn = onRequestCancelFn.mock.calls[0]?.[0];
	if (requestFn === undefined || cancelFn === undefined)
		throw new Error("Missing bridge listeners.");
	return {
		owner,
		readProjectFx,
		routerState,
		blockFn: () => {
			blocked = true;
		},
		causes,
		requestFn,
		cancelFn,
		respondRequestFn,
		closeFn: async () => {
			await Effect.runPromise(bridge.shutdownFx);
			await Effect.runPromise(owner.shutdownFx);
			registry.dispose();
			await Effect.runPromise(Scope.close(scope, Exit.void));
			vi.restoreAllMocks();
			vi.unstubAllGlobals();
		},
	};
};
