import { Cause, Clock, Deferred, Effect, Layer } from "effect";
import { vi } from "vitest";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";

import { ApplicationDiagnostics } from "~/application-diagnostics/service/ApplicationDiagnostics";
import { createClientEditorMcpRequestBridgeFx } from "~/authoring-mcp/fx/createClientEditorMcpRequestBridgeFx";
import type { EditorMcpRequestTransport } from "~/authoring-mcp/service/EditorMcpRequestTransport";
import { createEditorBoardGameResourceFx } from "~/editor-board/fx/createEditorBoardGameResourceFx";
import { TickClockFx } from "~/game-tick/context/TickClockFx";
import { ProjectRepository } from "~/project-authoring/service/ProjectRepository";
import { ProjectResourceUrls } from "~/project-resource/service/ProjectResourceUrls";
import { failedCreationProject as project } from "~test/editor-board/fx/createEditorBoardGameResourceFx.release.test/failedCreationProject";
import { UnusedEditorProjectRepository } from "~test/support/UnusedEditorProjectRepository";

export const createFixtureFn = async (
	tickClockFx = Clock.currentTimeMillis,
	readGate?: Deferred.Deferred<void>,
	router?: createClientEditorMcpRequestBridgeFx.Props["router"],
) => {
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
		createEditorBoardGameResourceFx().pipe(
			Effect.provide(
				Layer.mergeAll(
					Layer.succeed(ApplicationDiagnostics, {
						writeApplicationLogFx: () => Effect.void,
						writeDiagnosticRecordFx: () => Effect.void,
					}),
					Layer.succeed(ProjectResourceUrls, {
						openSessionFx: Effect.succeed({
							readUrlFn: () => "test:board",
						}),
					}),
					Layer.succeed(TickClockFx, tickClockFx),
				),
			),
		),
	);
	await Effect.runPromise(owner.syncFx(project));
	const onRequestFn = vi.fn<EditorMcpRequestTransport["onRequestFn"]>(() => () => undefined);
	const onRequestCancelFn = vi.fn<EditorMcpRequestTransport["onRequestCancelFn"]>(
		() => () => undefined,
	);
	const respondRequestFn = vi.fn<EditorMcpRequestTransport["respondRequestFn"]>();
	const causes: Cause.Cause<unknown>[] = [];
	const bridge = await Effect.runPromise(
		createClientEditorMcpRequestBridgeFx({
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
							...UnusedEditorProjectRepository,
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
		},
	};
};
