// long-file: 254 lines; one gated bootstrap fixture: both settle orders of routed bootstrap and project read, plus replacement retirement, run on the same deferred create and read gates.
// @vitest-environment jsdom
import {
	createMemoryHistory,
	createRootRoute,
	createRoute,
	createRouter,
} from "@tanstack/react-router";
import { Deferred, Effect, Exit, Fiber, Layer, Scope, SubscriptionRef } from "effect";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";
import { expect, it, vi } from "vitest";
import { ApplicationDiagnostics } from "~/application-diagnostics/service/ApplicationDiagnostics";
import { createClientStudioCommandBridgeFx } from "~studio/studio-command/fx/createClientStudioCommandBridgeFx";
import type { StudioCommandTransport } from "~studio/studio-command/service/StudioCommandTransport";
import { StudioProjectReplacementEpochAtom } from "~studio/authoring-session/atom/StudioProjectReplacementEpochAtom";
import { createStudioBoardGameResourceFx } from "~studio/studio-board/fx/createStudioBoardGameResourceFx";
import { ProjectRepository } from "~studio/project-authoring/service/ProjectRepository";
import { ProjectResourceUrls } from "~studio/project-resource/service/ProjectResourceUrls";
import { studioBoardTestProject as project } from "~test/studio-board/support/studioBoardTestProject";
import { UnusedStudioProjectRepository } from "~test/support/UnusedStudioProjectRepository";

import { RendererLifecycle } from "~/application-runtime/service/RendererLifecycle";
import { IdleRendererLifecycle } from "~test/support/IdleRendererLifecycle";
import { createGameWorkerTransportFixtureFx } from "~test/game-worker/support/createGameWorkerTransportFixtureFx";

const createFixtureFn = async () => {
	const scope = Effect.runSync(Scope.make());
	const transport = await Effect.runPromise(
		createGameWorkerTransportFixtureFx().pipe(Scope.provide(scope)),
	);
	vi.stubGlobal("Worker", transport.Worker);
	const createEntered = Deferred.makeUnsafe<void>();
	const createGate = Deferred.makeUnsafe<void>();
	const readEntered = Deferred.makeUnsafe<void>();
	const readGate = Deferred.makeUnsafe<void>();
	const registry = AtomRegistry.make();
	const owner = await Effect.runPromise(
		createStudioBoardGameResourceFx().pipe(
			Effect.provide(
				Layer.mergeAll(
					Layer.succeed(RendererLifecycle, IdleRendererLifecycle),
					Layer.succeed(ApplicationDiagnostics, {
						writeApplicationLogFx: () => Effect.void,
						writeDiagnosticRecordFx: () => Effect.void,
					}),
					Layer.succeed(ProjectResourceUrls, {
						openSessionFx: () =>
							Deferred.succeed(createEntered, undefined).pipe(
								Effect.andThen(Deferred.await(createGate)),
								Effect.as({
									readUrlFn: () => "test:board",
								}),
							),
					}),
				),
			),
		),
	);
	let startup: Fiber.Fiber<void, unknown> | undefined;
	const root = createRootRoute();
	const rootApp = createRoute({
		getParentRoute: () => root,
		id: "_app",
	});
	const studio = createRoute({
		getParentRoute: () => rootApp,
		path: "/studio/$projectId",
		// The real route starts Board synchronization without awaiting it.
		onEnter: () => {
			startup = Effect.runFork(owner.syncFx(project));
		},
	});
	const router = createRouter({
		routeTree: root.addChildren([
			rootApp.addChildren([
				studio.addChildren([
					createRoute({
						getParentRoute: () => studio,
						path: "board",
					}),
				]),
			]),
		]),
		history: createMemoryHistory({
			initialEntries: [
				`/studio/${project.projectId}/board`,
			],
		}),
		isServer: false,
	});
	await router.load();
	await Effect.runPromise(Deferred.await(createEntered));
	const initializing = startup;
	if (initializing === undefined) throw new Error("Missing routed bootstrap.");
	expect(SubscriptionRef.getUnsafe(owner.state).type).toBe("loading");
	const responseFn = vi.fn<StudioCommandTransport["respondRequestFn"]>();
	const onRequestFn = vi.fn<StudioCommandTransport["onRequestFn"]>(() => () => undefined);
	const bridge = await Effect.runPromise(
		createClientStudioCommandBridgeFx({
			owner,
			router,
			api: {
				onRequestFn,
				onRequestCancelFn: () => () => undefined,
				respondRequestFn: responseFn,
			},
			writeAdmission: {
				isNavigationBlockedFn: () => false,
			},
			unsavedChanges: {
				requestLeaveFn: async () => true,
			},
			refreshProjectFn: async () => {
				throw new Error("No Refresh request expected.");
			},
			runEffectFn: (effect, options) =>
				Effect.runPromise(
					effect.pipe(
						Effect.provideService(AtomRegistry.AtomRegistry, registry),
						Effect.provideService(ProjectRepository, {
							...UnusedStudioProjectRepository,
							awaitIdleFx: Effect.die("Unexpected idle wait."),
							createProjectFx: () => Effect.die("Unexpected create."),
							deleteItemFx: () => Effect.die("Unexpected delete."),
							listProjectsFx: Effect.die("Unexpected list."),
							replaceConfigFx: () => Effect.die("Unexpected write."),
							replaceResourceFx: () => Effect.die("Unexpected write."),
							upsertItemFx: () => Effect.die("Unexpected write."),
							readProjectFx: () =>
								Deferred.succeed(readEntered, undefined).pipe(
									Effect.andThen(Deferred.await(readGate)),
									Effect.as(project),
								),
						}),
					),
					options,
				),
		}),
	);
	const requestFn = onRequestFn.mock.calls[0]?.[0];
	if (requestFn === undefined) throw new Error("Missing request receiver.");
	requestFn({
		id: "first",
		kind: "board",
		projectId: project.projectId,
		commands: [
			{
				id: "manual",
				type: "mode",
				data: {
					mode: "manual",
				},
			},
		],
	});
	await Effect.runPromise(Deferred.await(readEntered));
	return {
		owner,
		registry,
		responseFn,
		router,
		releaseReadFn: () => Effect.runSync(Deferred.succeed(readGate, undefined)),
		finishBootstrapFn: async () => {
			Effect.runSync(Deferred.succeed(createGate, undefined));
			await Effect.runPromise(Fiber.join(initializing));
		},
		closeFn: async () => {
			Effect.runSync(Deferred.succeed(createGate, undefined));
			Effect.runSync(Deferred.succeed(readGate, undefined));
			await Effect.runPromise(Fiber.join(initializing));
			await Effect.runPromise(bridge.shutdownFx);
			await Effect.runPromise(owner.shutdownFx);
			registry.dispose();
			router.history.destroy();
			await Effect.runPromise(Scope.close(scope, Exit.void));
			vi.unstubAllGlobals();
		},
	};
};

it.each([
	"ready-first",
	"read-first",
] as const)(
	"admits the first MCP batch when routed bootstrap and its project read settle %s",
	async (order) => {
		const fixture = await createFixtureFn();
		try {
			const visit = fixture.router.state.matches;
			if (order === "ready-first") await fixture.finishBootstrapFn();
			fixture.releaseReadFn();
			if (order === "read-first") {
				await Effect.runPromise(Effect.yieldNow);
				expect(fixture.responseFn).not.toHaveBeenCalled();
				await fixture.finishBootstrapFn();
			}
			await vi.waitFor(() => expect(fixture.responseFn).toHaveBeenCalledOnce());
			expect(fixture.router.state.matches).toBe(visit);
			expect(fixture.responseFn).toHaveBeenCalledWith({
				id: "first",
				result: expect.objectContaining({
					status: "success",
				}),
			});
			expect(SubscriptionRef.getUnsafe(fixture.owner.manualMode)).toBe(true);
		} finally {
			await fixture.closeFn();
		}
	},
);

it("retires a loading MCP read after a completed same-revision project replacement", async () => {
	const fixture = await createFixtureFn();
	try {
		await fixture.finishBootstrapFn();
		const ready = SubscriptionRef.getUnsafe(fixture.owner.state);
		if (ready.type !== "ready") throw new Error("Missing initialized Board.");
		await Effect.runPromise(
			fixture.owner.resetFx(
				{
					...project,
					title: "Refreshed",
					config: {
						...project.config,
						meta: {
							...project.config.meta,
							title: "Refreshed",
						},
					},
				},
				ready.resource.game,
			),
		);
		fixture.registry.update(
			StudioProjectReplacementEpochAtom(project.projectId),
			(epoch) => epoch + 1,
		);
		fixture.releaseReadFn();
		await vi.waitFor(() => expect(fixture.responseFn).toHaveBeenCalledOnce());
		expect(fixture.responseFn).toHaveBeenCalledWith({
			id: "first",
			result: expect.objectContaining({
				status: "failed",
				failure: expect.objectContaining({
					code: "admission",
					executionStatus: "not_started",
				}),
			}),
		});
		expect(SubscriptionRef.getUnsafe(fixture.owner.manualMode)).toBe(false);
	} finally {
		await fixture.closeFn();
	}
});
