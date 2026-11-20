import { routeTree } from "~web/routeTree.gen";
// @vitest-environment jsdom
import { Deferred, Effect, Exit, Scope } from "effect";
import { expect, it, vi } from "vitest";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { LoadingScreen } from "~/primitive/ui/LoadingScreen";
import { createWebRouterFx } from "~web/application-shell/fx/createWebRouterFx";

it.each([
	"studio-demo",
] as const)(
	"retains the document-owned %s activation when a route waiter aborts, then reentry joins the same host",
	async (host) => {
		const scope = Scope.makeUnsafe();
		const started = Deferred.makeUnsafe<void>();
		const ready = Deferred.makeUnsafe<void>();
		const retiredFn = vi.fn();
		const output = {
			demoProjectId: "demo.project",
			rendererRuntime: RendererRuntime,
		};
		const activationFx = Effect.acquireRelease(Effect.void, () => Effect.sync(retiredFn)).pipe(
			Effect.andThen(Deferred.succeed(started, undefined)),
			Effect.andThen(Deferred.await(ready)),
			Effect.as(output),
			Effect.provideService(Scope.Scope, scope),
		);
		const studioDemoFn = vi.fn(() => activationFx);
		const router = Effect.runSync(
			createWebRouterFx({
				routeTree,
				pendingComponent: LoadingScreen,
				rendererRuntime: RendererRuntime,
				documentScope: scope,
				activateStudioDemoFx: studioDemoFn,
			}),
		);
		const operationFx = {
			"studio-demo": router.options.context.studioDemoActivationFx,
		}[host];
		const controller = new AbortController();
		try {
			const first = Effect.runPromiseExit(operationFx, {
				signal: controller.signal,
			});
			await Effect.runPromise(Deferred.await(started));
			controller.abort();
			expect(Exit.isFailure(await first)).toBe(true);
			expect(retiredFn).not.toHaveBeenCalled();
			const second = Effect.runPromise(operationFx);
			Effect.runSync(Deferred.succeed(ready, undefined));
			expect(await second).toBe(output);
			expect(await Effect.runPromise(operationFx)).toBe(output);
			expect(
				{
					"studio-demo": studioDemoFn,
				}[host],
			).toHaveBeenCalledOnce();
		} finally {
			await Effect.runPromise(Scope.close(scope, Exit.void));
			router.history.destroy();
		}
		expect(retiredFn).toHaveBeenCalledOnce();
	},
);
