// @vitest-environment jsdom
import { Effect, Exit, Scope } from "effect";
import { describe, expect, it, vi } from "vitest";
import { type InstalledGameEngineResource } from "~/installed-game/type/InstalledGameEngineResource";
import { GameEngineResourceFx } from "~/installed-game/service/GameEngineResourceFx";
import { bootstrapRendererControlledCloseFx } from "~/application-runtime/fx/bootstrapRendererControlledCloseFx";
import {
	adoptTestGameEngineResourceFx,
	createTestRendererRuntime,
} from "~test/support/createTestRendererRuntime";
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

});
