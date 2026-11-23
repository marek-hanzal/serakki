import {
	createMemoryHistory,
	createRootRouteWithContext,
	createRouter,
} from "@tanstack/react-router";
import { Context, Deferred, Effect, Layer, ManagedRuntime, Scope, SubscriptionRef } from "effect";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";
import { vi } from "vitest";
import { ApplicationDiagnostics } from "~/diagnostics/service/ApplicationDiagnostics";
import { RendererAtomRegistry } from "~/renderer/atom/RendererAtomRegistry";
import type { RootContext } from "~/routing/context/RootContext";
import { createDocumentRouteSessionFx } from "~studio/routing/fx/createDocumentRouteSessionFx";
import { createClientStudioCommandBridgeFx } from "~studio/studio-command/fx/createClientStudioCommandBridgeFx";
import type { StudioCommandTransport } from "~studio/studio-command/service/StudioCommandTransport";
import { createStudioUnsavedChangesOwnerFx } from "~studio/authoring-session/fx/createStudioUnsavedChangesOwnerFx";
import { refreshStudioProjectFx } from "~studio/authoring-session/fx/refreshStudioProjectFx";
import { StudioUnsavedChanges } from "~studio/authoring-session/service/StudioUnsavedChanges";
import { StudioBoardGameResource } from "~studio/studio-board/service/StudioBoardGameResource";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { createProjectWriteAdmissionFx } from "~studio/project-authoring/fx/createProjectWriteAdmissionFx";
import { StudioProjectHost } from "~studio/project-authoring/service/StudioProjectHost";
import { UnusedStudioProjectHost } from "~test/support/UnusedStudioProjectHost";
import { ProjectRepository } from "~studio/project-authoring/service/ProjectRepository";
import { ProjectWriteAdmission } from "~studio/project-authoring/service/ProjectWriteAdmission";
import { ProjectResourceUrls } from "~studio/project-resource/service/ProjectResourceUrls";
import { createTestRootContextFn } from "~test/routing/fn/createTestRootContextFn";
import { studioTestPayload } from "~test/project-authoring/support/studioTestPayload";
import { UnusedStudioProjectRepository } from "~test/support/UnusedStudioProjectRepository";
import { createTestApplicationDiagnosticsFx } from "~test/support/fx/createTestApplicationDiagnosticsFx";

export const createDocumentBridgeFixtureFn = async (outcome: "success" | "failure") => {
	const events: string[] = [];
	const reading = Deferred.makeUnsafe<void>();
	const disk = Deferred.makeUnsafe<void>();
	const aborting = Deferred.makeUnsafe<void>();
	const responses = Deferred.makeUnsafe<void>();
	const unsavedChanges = Effect.runSync(createStudioUnsavedChangesOwnerFx());
	const writeAdmission = Effect.runSync(createProjectWriteAdmissionFx);
	const owner: StudioBoardGameResource = {
		state: Effect.runSync(
			SubscriptionRef.make<StudioBoardGameResource.State>({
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
		releaseCurrentFx: Effect.sync(() => events.push("board-release")),
		shutdownFx: Effect.void,
	};
	const hostLayer = Layer.mergeAll(
		Layer.succeed(AtomRegistry.AtomRegistry, RendererAtomRegistry),
		Layer.succeed(StudioBoardGameResource, owner),
		Layer.succeed(ProjectWriteAdmission, writeAdmission),
		Layer.succeed(StudioUnsavedChanges, unsavedChanges),
		Layer.succeed(ProjectResourceUrls, {
			openSessionFx: () => Effect.die("No resource access expected."),
		}),
		Layer.effect(
			ApplicationDiagnostics,
			createTestApplicationDiagnosticsFx(() => undefined),
		),
		Layer.succeed(ProjectRepository, {
			...UnusedStudioProjectRepository,
			awaitIdleFx: Effect.void,
			awaitProjectIdleFx: () => Effect.void,
			createProjectFx: () => Effect.die("Unexpected create."),
			deleteItemFx: () => Effect.die("Unexpected delete."),
			listProjectsFx: Effect.die("Unexpected list."),
			readProjectFx: () => Effect.die("Unexpected read."),
			replaceConfigFx: () => Effect.die("Unexpected write."),
			replaceResourceFx: () => Effect.die("Unexpected write."),
			upsertItemFx: () => Effect.die("Unexpected write."),
		}),
		Layer.succeed(StudioProjectHost, {
			...UnusedStudioProjectHost,
			refreshProjectFx: () =>
				Deferred.succeed(reading, undefined).pipe(
					Effect.andThen(Deferred.await(disk)),
					Effect.andThen(
						outcome === "failure"
							? Effect.die("Disk failed after admission.")
							: Effect.succeed({
									token: "refresh-token",
									project: {
										projectId: "project",
										title: "Test",
										version: {
											major: 1,
											minor: 0,
										},
										createdAtMs: 1,
										updatedAtMs: 2,
										revision: 2,
										config: prepareGameConfigFn(studioTestPayload.config),
										resources: [],
									},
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
	const onRequestFn = vi.fn<StudioCommandTransport["onRequestFn"]>(
		() => () => events.push("unsubscribe"),
	);
	const respondRequestFn = vi.fn<StudioCommandTransport["respondRequestFn"]>(() => {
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
			createClientStudioCommandBridgeFx({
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
								routeId: "/_app/studio/$projectId",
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
						refreshStudioProjectFx({
							projectId,
							allowProjectIdChange: false,
							isNavigationPendingFn: () => false,
						}).pipe(
							Effect.map(({ project: fresh, token }) => {
								if (token === undefined)
									throw new Error("Missing fixture Refresh token.");
								return {
									status: "refreshed" as const,
									token,
									projectId: fresh.projectId,
									revision: fresh.revision,
									itemCount: fresh.config.itemById.size,
									resourceCount: fresh.resources.length,
								};
							}),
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
