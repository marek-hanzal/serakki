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
import { UnusedEditorProjectRepository } from "~test/support/UnusedEditorProjectRepository";
import {
	createResource,
	createLifecycle,
	frameHarness,
	runtimes,
} from "~test/application-runtime/fx/bootstrapRendererControlledCloseFx.test/fixture";

const createRouter = () => {
	const navigate = vi.fn(() => Promise.resolve());
	return {
		navigate,
		router: {
			navigate,
		},
	};
};

describe("bootstrapRendererControlledCloseFx", () => {
	it("replace-navigates an active Game and waits for its painted completion hold", async () => {
		const resource = await createResource("package:close");
		const { rendererRuntime } = createTestRendererRuntime({
			createResourceFx: () => Effect.succeed(resource),
		});
		runtimes.push(rendererRuntime);
		vi.useRealTimers();
		await rendererRuntime.runPromise(adoptTestGameEngineResourceFx("package:close"));
		vi.useFakeTimers();
		const lifecycle = createLifecycle();
		const router = createRouter();
		const frames = frameHarness();
		const closeScope = Effect.runSync(Scope.make());
		rendererRuntime.runSync(
			bootstrapRendererControlledCloseFx({
				lifecycle: lifecycle.lifecycle,
				requestEditorLeaveFx: Effect.succeed(true),
				rendererRuntime,
				router: router.router,
			}).pipe(Effect.provideService(Scope.Scope, closeScope)),
		);

		await lifecycle.readBeforeClose()();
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
		expect(frames.callbacks).toHaveLength(1);
		frames.callbacks.shift()?.(16);
		await Promise.resolve();
		await vi.advanceTimersByTimeAsync(149);
		expect(ready).toBe(false);
		await vi.advanceTimersByTimeAsync(1);
		await presentation;
		expect(ready).toBe(true);

		await Effect.runPromise(Scope.close(closeScope, Exit.void));
		expect(lifecycle.removeBeforeClose).toHaveBeenCalledOnce();
		expect(lifecycle.removeBeforeCloseReady).toHaveBeenCalledOnce();
	});

	it("closes directly when no current or pending Game exists", async () => {
		const { rendererRuntime } = createTestRendererRuntime({
			createResourceFx: () => Effect.never,
		});
		runtimes.push(rendererRuntime);
		const lifecycle = createLifecycle();
		const router = createRouter();
		const frames = frameHarness();
		const closeScope = Effect.runSync(Scope.make());
		rendererRuntime.runSync(
			bootstrapRendererControlledCloseFx({
				lifecycle: lifecycle.lifecycle,
				requestEditorLeaveFx: Effect.succeed(true),
				rendererRuntime,
				router: router.router,
			}).pipe(Effect.provideService(Scope.Scope, closeScope)),
		);

		await lifecycle.readBeforeClose()();
		await lifecycle.readBeforeCloseReady()();

		expect(router.navigate).not.toHaveBeenCalled();
		expect(frames.requestAnimationFrame).not.toHaveBeenCalled();
		await Effect.runPromise(Scope.close(closeScope, Exit.void));
	});

	it("cancels native close before joining writes when an editor draft stays unsaved", async () => {
		const { rendererRuntime } = createTestRendererRuntime({
			createResourceFx: () => Effect.never,
		});
		runtimes.push(rendererRuntime);
		const lifecycle = createLifecycle();
		const router = createRouter();
		const closeScope = Effect.runSync(Scope.make());
		rendererRuntime.runSync(
			bootstrapRendererControlledCloseFx({
				lifecycle: lifecycle.lifecycle,
				requestEditorLeaveFx: Effect.succeed(false),
				rendererRuntime,
				router: router.router,
			}).pipe(Effect.provideService(Scope.Scope, closeScope)),
		);

		await expect(lifecycle.readBeforeClose()()).rejects.toThrow("unsaved changes");
		expect(router.navigate).not.toHaveBeenCalled();
		await Effect.runPromise(Scope.close(closeScope, Exit.void));
	});

	it("waits for admitted editor operations before selecting an active Game exit route", async () => {
		const idle = Effect.runSync(Deferred.make<void>());
		const resource = await createResource("package:editor-idle");
		const repository: ProjectRepository.Service = {
			...UnusedEditorProjectRepository,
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
			editorProjectRepository: repository,
		});
		runtimes.push(rendererRuntime);
		vi.useRealTimers();
		await rendererRuntime.runPromise(adoptTestGameEngineResourceFx("package:editor-idle"));
		vi.useFakeTimers();
		const lifecycle = createLifecycle();
		const router = createRouter();
		const closeScope = Effect.runSync(Scope.make());
		rendererRuntime.runSync(
			bootstrapRendererControlledCloseFx({
				lifecycle: lifecycle.lifecycle,
				requestEditorLeaveFx: Effect.succeed(true),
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
				packageId: "package:editor-idle",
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
		const router = createRouter();
		const closeScope = Effect.runSync(Scope.make());
		rendererRuntime.runSync(
			bootstrapRendererControlledCloseFx({
				lifecycle: lifecycle.lifecycle,
				requestEditorLeaveFx: Effect.succeed(true),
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
