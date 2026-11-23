// @vitest-environment jsdom
import { routeTree } from "~/routeTree.gen";
import { LoadingScreen } from "~/primitive/ui/LoadingScreen";
import { Deferred, Effect, Exit, Scope } from "effect";
import { expect, it, vi } from "vitest";
import { createSerakkiRouterFx } from "~/routing/fx/createSerakkiRouterFx";
import { resolveRouteViewTransitionTypesFx } from "~/routing/fx/resolveRouteViewTransitionTypesFx";
import { RendererRuntime } from "~/renderer/service/RendererRuntime";

it("retains the document-owned activation when a route waiter aborts, then reentry joins the same host", async () => {
	const started = Deferred.makeUnsafe<void>();
	const ready = Deferred.makeUnsafe<void>();
	const retiredFn = vi.fn();
	const output = {
		rendererRuntime: RendererRuntime,
	};
	const activateFn = vi.fn(
		({ context }: { readonly context: { readonly documentScope: Scope.Scope } }) =>
			Effect.acquireRelease(Effect.void, () => Effect.sync(retiredFn)).pipe(
				Effect.andThen(Deferred.succeed(started, undefined)),
				Effect.andThen(Deferred.await(ready)),
				Effect.as(output),
				Effect.provideService(Scope.Scope, context.documentScope),
			),
	);
	const router = Effect.runSync(
		createSerakkiRouterFx({
			routeTree,
			pendingComponent: LoadingScreen,
			rendererRuntime: RendererRuntime,
			retainAppRoutes: true,
			resolveViewTransitionTypesFx: resolveRouteViewTransitionTypesFx,
			activateDocumentFx: activateFn,
		}),
	);
	const scope = router.options.context.documentScope;
	const operationFx = router.options.context.documentActivationFx;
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
		expect(activateFn).toHaveBeenCalledOnce();
	} finally {
		await Effect.runPromise(Scope.close(scope, Exit.void));
		router.history.destroy();
	}
	expect(retiredFn).toHaveBeenCalledOnce();
});

it("document retirement interrupts pending activation and never installs its late host", async () => {
	const started = Deferred.makeUnsafe<void>();
	const interruptedFn = vi.fn();
	const installFn = vi.fn();
	let completeFn: (() => void) | undefined;
	const activationFx = Deferred.succeed(started, undefined).pipe(
		Effect.andThen(
			Effect.promise(
				() =>
					new Promise<void>((resolveFn) => {
						completeFn = resolveFn;
					}),
			),
		),
		Effect.andThen(Effect.sync(installFn)),
		Effect.as({
			rendererRuntime: RendererRuntime,
		}),
		Effect.onInterrupt(() => Effect.sync(interruptedFn)),
	);
	const router = Effect.runSync(
		createSerakkiRouterFx({
			routeTree,
			pendingComponent: LoadingScreen,
			rendererRuntime: RendererRuntime,
			retainAppRoutes: true,
			resolveViewTransitionTypesFx: resolveRouteViewTransitionTypesFx,
			activateDocumentFx: () => activationFx,
		}),
	);
	const scope = router.options.context.documentScope;
	const waiting = Effect.runPromiseExit(router.options.context.documentActivationFx);
	await Effect.runPromise(Deferred.await(started));
	await Effect.runPromise(Scope.close(scope, Exit.void));
	expect(Exit.isFailure(await waiting)).toBe(true);
	completeFn?.();
	await Promise.resolve();
	expect(interruptedFn).toHaveBeenCalledOnce();
	expect(installFn).not.toHaveBeenCalled();
	router.history.destroy();
});
