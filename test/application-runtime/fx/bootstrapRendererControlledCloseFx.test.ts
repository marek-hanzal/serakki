// @vitest-environment jsdom
import { Deferred, Effect, Exit, Scope } from "effect";
import { describe, expect, it, vi } from "vitest";
import { ProjectRepository } from "~/project-authoring/service/ProjectRepository";
import { type InstalledGameEngineResource } from "~/installed-game/type/InstalledGameEngineResource";
import { GameEngineResourceFx } from "~/installed-game/service/GameEngineResourceFx";
import { bootstrapRendererControlledCloseFx } from "~/application-runtime/fx/bootstrapRendererControlledCloseFx";
import {
	adoptTestGameEngineResourceFx,
	createTestRendererRuntime,
} from "~test/support/createTestRendererRuntime";
import { UnusedStudioProjectRepository } from "~test/support/UnusedStudioProjectRepository";
import {
	createResource,
	createLifecycle,
	frameHarness,
	runtimes,
} from "~test/application-runtime/fx/bootstrapRendererControlledCloseFx.test/fixture";

const createRouter = (
	rendererRuntime: ReturnType<typeof createTestRendererRuntime>["rendererRuntime"],
	resource: InstalledGameEngineResource,
) => {
	const state: {
		status: string;
		matches: Array<{
			routeId: string;
			status: string;
			loaderData: unknown;
		}>;
	} = {
		status: "idle",
		matches: [],
	};
	const navigate = vi.fn(async () => {
		await rendererRuntime.runPromise(
			Effect.flatMap(GameEngineResourceFx, (service) => service.closeFx(resource)),
		);
		state.matches = [
			{
				routeId: "/desktop/game/$packageId/action/exit",
				status: "success",
				loaderData: resource,
			},
		];
	});
	return {
		navigate,
		router: {
			navigate,
			state,
		},
	};
};

describe("bootstrapRendererControlledCloseFx", () => {
	it("replace-navigates an active Game and waits for its active View Transition without an artificial hold", async () => {
		const resource = await createResource("package:close");
		const { rendererRuntime } = createTestRendererRuntime({
			createResourceFx: () => Effect.succeed(resource),
		});
		runtimes.push(rendererRuntime);
		vi.useRealTimers();
		await rendererRuntime.runPromise(adoptTestGameEngineResourceFx("package:close"));
		const lifecycle = createLifecycle();
		const router = createRouter(rendererRuntime, resource);
		const frames = frameHarness();
		const finished = Promise.withResolvers<void>();
		Object.defineProperty(document, "startViewTransition", {
			configurable: true,
			value: () => {},
		});
		Object.defineProperty(document, "activeViewTransition", {
			configurable: true,
			get: () => ({
				finished: finished.promise,
			}),
		});
		const closeScope = Effect.runSync(Scope.make());
		rendererRuntime.runSync(
			bootstrapRendererControlledCloseFx({
				lifecycle: lifecycle.lifecycle,
				requestStudioLeaveFx: Effect.succeed(true),
				rendererRuntime,
				router: router.router,
			}).pipe(Effect.provideService(Scope.Scope, closeScope)),
		);

		await lifecycle.readBeforeClose()();
		vi.useFakeTimers();
		expect(router.navigate).toHaveBeenCalledWith({
			to: "/desktop/game/$packageId/action/exit",
			params: {
				packageId: "package:close",
			},
			replace: true,
		});

		let ready = false;
		const presentation = lifecycle
			.readBeforeCloseReady()()
			.then(() => {
				ready = true;
			});
		expect(frames.callbacks).toHaveLength(1);
		frames.callbacks.shift()?.(0);
		await Promise.resolve();
		expect(ready).toBe(false);
		finished.resolve();
		await presentation;
		expect(ready).toBe(true);
		Reflect.deleteProperty(document, "startViewTransition");
		Reflect.deleteProperty(document, "activeViewTransition");

		await Effect.runPromise(Scope.close(closeScope, Exit.void));
	});

	it("waits for admitted Studio operations before selecting an active Game exit route", async () => {
		const idle = Effect.runSync(Deferred.make<void>());
		const resource = await createResource("package:studio-idle");
		const repository: ProjectRepository.Service = {
			...UnusedStudioProjectRepository,
			awaitIdleFx: Deferred.await(idle),
			createProjectFx: () => Effect.die("Unexpected create."),
			listProjectsFx: Effect.die("Unexpected list."),
			readProjectFx: () => Effect.die("Unexpected read."),
			replaceConfigFx: () => Effect.die("Unexpected config save."),
			replaceResourceFx: () => Effect.die("Unexpected resource replacement."),
			deleteItemFx: () => Effect.die("Unexpected item delete."),
			upsertItemFx: () => Effect.die("Unexpected item save."),
		};
		const { rendererRuntime } = createTestRendererRuntime({
			createResourceFx: () => Effect.succeed(resource),
			studioProjectRepository: repository,
		});
		runtimes.push(rendererRuntime);
		vi.useRealTimers();
		await rendererRuntime.runPromise(adoptTestGameEngineResourceFx("package:studio-idle"));
		const lifecycle = createLifecycle();
		const router = createRouter(rendererRuntime, resource);
		const closeScope = Effect.runSync(Scope.make());
		rendererRuntime.runSync(
			bootstrapRendererControlledCloseFx({
				lifecycle: lifecycle.lifecycle,
				requestStudioLeaveFx: Effect.succeed(true),
				rendererRuntime,
				router: router.router,
			}).pipe(Effect.provideService(Scope.Scope, closeScope)),
		);

		let closed = false;
		const close = lifecycle
			.readBeforeClose()()
			.then(() => {
				closed = true;
			});
		await Promise.resolve();
		expect(closed).toBe(false);
		Effect.runSync(Deferred.succeed(idle, undefined));
		await close;
		expect(closed).toBe(true);
		expect(router.navigate).toHaveBeenCalledWith({
			to: "/desktop/game/$packageId/action/exit",
			params: {
				packageId: "package:studio-idle",
			},
			replace: true,
		});
		await Effect.runPromise(Scope.close(closeScope, Exit.void));
	});

	it("joins pending singleton creation before selecting the exact exit route", async () => {
		vi.useRealTimers();
		const resource = await createResource("package:pending");
		const creation = Effect.runSync(Deferred.make<InstalledGameEngineResource>());
		const createResourceFx = vi.fn(() => Deferred.await(creation));
		const { rendererRuntime } = createTestRendererRuntime({
			createResourceFx,
		});
		runtimes.push(rendererRuntime);
		const scope = Effect.runSync(Scope.make());
		const acquisition = rendererRuntime.runPromise(
			GameEngineResourceFx.pipe(
				Effect.flatMap((service) =>
					service.acquireLeaseFx({
						packageId: "package:pending",
					}),
				),
				Effect.provideService(Scope.Scope, scope),
			),
		);
		const lifecycle = createLifecycle();
		const router = createRouter(rendererRuntime, resource);
		const closeScope = Effect.runSync(Scope.make());
		rendererRuntime.runSync(
			bootstrapRendererControlledCloseFx({
				lifecycle: lifecycle.lifecycle,
				requestStudioLeaveFx: Effect.succeed(true),
				rendererRuntime,
				router: router.router,
			}).pipe(Effect.provideService(Scope.Scope, closeScope)),
		);

		const beforeClose = lifecycle.readBeforeClose()();
		await vi.waitFor(() => expect(createResourceFx).toHaveBeenCalledOnce());
		expect(router.navigate).not.toHaveBeenCalled();
		Effect.runSync(Deferred.succeed(creation, resource));
		await acquisition;
		await beforeClose;

		expect(router.navigate).toHaveBeenCalledWith({
			to: "/desktop/game/$packageId/action/exit",
			params: {
				packageId: "package:pending",
			},
			replace: true,
		});
		await Effect.runPromise(Scope.close(scope, Exit.void));
		await Effect.runPromise(Scope.close(closeScope, Exit.void));
	});
});
