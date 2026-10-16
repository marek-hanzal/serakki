import {
	createMemoryHistory,
	createRootRouteWithContext,
	createRouter,
} from "@tanstack/react-router";
import { Context, Deferred, Effect, Layer, ManagedRuntime, Scope, SubscriptionRef } from "effect";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";
import { vi } from "vitest";
import { ApplicationDiagnostics } from "~/application-diagnostics/service/ApplicationDiagnostics";
import { RendererAtomRegistry } from "~/application-runtime/atom/RendererAtomRegistry";
import type { RootContext } from "~/application-shell/context/RootContext";
import { createDocumentRouteSessionFx } from "~/application-shell/fx/createDocumentRouteSessionFx";
import { createClientEditorMcpRequestBridgeFx } from "~/authoring-mcp/fx/createClientEditorMcpRequestBridgeFx";
import type { EditorMcpRequestTransport } from "~/authoring-mcp/service/EditorMcpRequestTransport";
import { createEditorUnsavedChangesOwnerFx } from "~/authoring-session/fx/createEditorUnsavedChangesOwnerFx";
import { refreshEditorProjectFx } from "~/authoring-session/fx/refreshEditorProjectFx";
import { EditorUnsavedChanges } from "~/authoring-session/service/EditorUnsavedChanges";
import { EditorBoardGameResource } from "~/editor-board/service/EditorBoardGameResource";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { createProjectWriteAdmissionFx } from "~/project-authoring/fx/createProjectWriteAdmissionFx";
import { EditorProjectHost } from "~/project-authoring/service/EditorProjectHost";
import { ProjectRepository } from "~/project-authoring/service/ProjectRepository";
import { ProjectWriteAdmission } from "~/project-authoring/service/ProjectWriteAdmission";
import { ProjectResourceUrls } from "~/project-resource/service/ProjectResourceUrls";
import { createTestRootContextFn } from "~test/application-shell/fn/createTestRootContextFn";
import { editorTestPayload } from "~test/project-authoring/support/editorTestPayload";
import { UnusedEditorProjectRepository } from "~test/support/UnusedEditorProjectRepository";
import { createTestApplicationDiagnosticsFx } from "~test/support/fx/createTestApplicationDiagnosticsFx";

export const createDocumentBridgeFixtureFn = async (outcome: "success" | "failure") => {
	const events: string[] = [];
	const reading = Deferred.makeUnsafe<void>();
	const disk = Deferred.makeUnsafe<void>();
	const aborting = Deferred.makeUnsafe<void>();
	const responses = Deferred.makeUnsafe<void>();
	const unsavedChanges = Effect.runSync(createEditorUnsavedChangesOwnerFx());
	const writeAdmission = Effect.runSync(createProjectWriteAdmissionFx);
	const owner: EditorBoardGameResource = {
		state: Effect.runSync(
			SubscriptionRef.make<EditorBoardGameResource.State>({
				type: "idle",
			}),
		),
		manualMode: Effect.runSync(SubscriptionRef.make(false)),
		setModeFx: () => Effect.void,
		runCommandsFx: () => Effect.die("Refresh must not execute Board commands."),
		registerSceneCaptureFn: () => () => undefined,
		resetFx: () => Effect.void,
		syncFx: () => Effect.sync(() => events.push("board-sync")),
		publishFx: () => Effect.void,
		advanceNoopFx: () => Effect.void,
		releaseCurrentFx: Effect.sync(() => events.push("board-release")),
		shutdownFx: Effect.void,
	};
	const hostLayer = Layer.mergeAll(
		Layer.succeed(AtomRegistry.AtomRegistry, RendererAtomRegistry),
		Layer.succeed(EditorBoardGameResource, owner),
		Layer.succeed(ProjectWriteAdmission, writeAdmission),
		Layer.succeed(EditorUnsavedChanges, unsavedChanges),
		Layer.succeed(ProjectResourceUrls, {
			openSessionFx: Effect.die("No resource access expected."),
		}),
		Layer.effect(
			ApplicationDiagnostics,
			createTestApplicationDiagnosticsFx(() => undefined),
		),
		Layer.succeed(ProjectRepository, {
			...UnusedEditorProjectRepository,
			awaitIdleFx: Effect.void,
			createProjectFx: () => Effect.die("Unexpected create."),
			deleteItemFx: () => Effect.die("Unexpected delete."),
			listProjectsFx: Effect.die("Unexpected list."),
			readProjectFx: () => Effect.die("Unexpected read."),
			replaceConfigFx: () => Effect.die("Unexpected write."),
			replaceResourceFx: () => Effect.die("Unexpected write."),
			upsertItemFx: () => Effect.die("Unexpected write."),
		}),
		Layer.succeed(EditorProjectHost, {
			refreshProjectFx: () =>
				Deferred.succeed(reading, undefined).pipe(
					Effect.andThen(Deferred.await(disk)),
					Effect.andThen(
						outcome === "failure"
							? Effect.die("Disk failed after admission.")
							: Effect.succeed({
									projectId: "project",
									title: "Test",
									version: {
										major: 1,
										minor: 0,
									},
									createdAtMs: 1,
									updatedAtMs: 2,
									revision: 2,
									config: prepareGameConfigFn(editorTestPayload.config),
									resources: [],
								}),
					),
				),
		}),
	);
	const runtime = ManagedRuntime.make(
		Layer.fromBuild((memoMap, scope) =>
			Layer.buildWithMemoMap(hostLayer, memoMap, scope).pipe(
				Effect.map((context) => Context.makeUnsafe<unknown>(context.mapUnsafe)),
			),
		),
	);
	const context = createTestRootContextFn({
		rendererRuntime: runtime,
	});
	const router = createRouter({
		routeTree: createRootRouteWithContext<RootContext>()(),
		context,
		history: createMemoryHistory(),
		isServer: false,
	});
	const onRequestFn = vi.fn<EditorMcpRequestTransport["onRequestFn"]>(
		() => () => events.push("unsubscribe"),
	);
	const respondRequestFn = vi.fn<EditorMcpRequestTransport["respondRequestFn"]>(() => {
		events.push("response");
		Effect.runSync(Deferred.succeed(responses, undefined));
	});
	await Effect.runPromise(
		createDocumentRouteSessionFx({
			context,
			router,
		}).pipe(Effect.provideService(Scope.Scope, context.documentScope)),
	);
	await Effect.runPromise(
		Effect.acquireRelease(
			createClientEditorMcpRequestBridgeFx({
				api: {
					onRequestFn,
					onRequestCancelFn: () => () => undefined,
					respondRequestFn,
				},
				owner,
				unsavedChanges,
				writeAdmission,
				router: {
					state: {
						status: "idle",
						matches: [
							{
								routeId: "/desktop/studio/$projectId",
								params: {
									projectId: "project",
								},
								status: "success",
							},
						],
					},
					navigate: async () => {
						throw new Error("Refresh must not navigate.");
					},
				},
				runEffectFn: (effect, options) => runtime.runPromise(effect, options),
				refreshProjectFn: (projectId, options) => {
					options.signal.addEventListener(
						"abort",
						() => Effect.runSync(Deferred.succeed(aborting, undefined)),
						{
							once: true,
						},
					);
					return runtime.runPromise(
						refreshEditorProjectFx({
							projectId,
							allowProjectIdChange: false,
							isNavigationPendingFn: () => false,
						}).pipe(
							Effect.map((fresh) => ({
								status: "refreshed" as const,
								projectId: fresh.projectId,
								revision: fresh.revision,
								itemCount: fresh.config.itemById.size,
								resourceCount: fresh.resources.length,
							})),
						),
						options,
					);
				},
			}),
			(bridge) => bridge.shutdownFx,
		).pipe(Effect.provideService(Scope.Scope, context.documentScope)),
	);
	const requestFn = onRequestFn.mock.calls[0]?.[0];
	if (requestFn === undefined) throw new Error("Missing request subscription.");
	return {
		events,
		disk,
		reading,
		aborting,
		responses,
		requestFn,
		respondRequestFn,
		retireFx: context.documentRetirementFx,
		disposeFn: async () => {
			await Effect.runPromise(context.documentRetirementFx);
			await runtime.dispose();
			router.history.destroy();
		},
	};
};
