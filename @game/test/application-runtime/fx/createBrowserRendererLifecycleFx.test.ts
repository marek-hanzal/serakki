// @vitest-environment jsdom

import { Effect, Exit, Scope } from "effect";
import { afterEach, expect, it, vi } from "vitest";
import { createBrowserRendererLifecycleFx } from "~/application-runtime/fx/createBrowserRendererLifecycleFx";

afterEach(() => vi.restoreAllMocks());
it("releases visibility waiters on both cancellation and visibility", async () => {
	let hidden = true;
	vi.spyOn(document, "visibilityState", "get").mockImplementation(() =>
		hidden ? "hidden" : "visible",
	);
	const remove = vi.spyOn(document, "removeEventListener");
	const lifecycle = Effect.runSync(createBrowserRendererLifecycleFx());
	const controller = new AbortController();
	const waiting = Effect.runPromise(lifecycle.waitUntilVisibleFx, {
		signal: controller.signal,
	});
	controller.abort();
	await expect(waiting).rejects.toBeDefined();
	expect(remove).toHaveBeenCalledWith("visibilitychange", expect.any(Function));
	remove.mockClear();
	const becomingVisible = Effect.runPromise(lifecycle.waitUntilVisibleFx);
	hidden = false;
	document.dispatchEvent(new Event("visibilitychange"));
	expect(await becomingVisible).toBeGreaterThanOrEqual(0);
	expect(remove).toHaveBeenCalledExactlyOnceWith("visibilitychange", expect.any(Function));
});
it("publishes document visibility and retires both pause listeners with their Scope", async () => {
	let hidden = false;
	vi.spyOn(document, "visibilityState", "get").mockImplementation(() =>
		hidden ? "hidden" : "visible",
	);
	const lifecycle = Effect.runSync(createBrowserRendererLifecycleFx());
	const listenerFn = vi.fn();
	const simulationFn = vi.fn();
	const scope = Effect.runSync(Scope.make());
	Effect.runSync(
		lifecycle
			.subscribeSystemPauseFx(listenerFn)
			.pipe(
				Effect.andThen(lifecycle.subscribeSimulationPauseFx(simulationFn)),
				Effect.provideService(Scope.Scope, scope),
			),
	);
	expect(simulationFn).toHaveBeenCalledExactlyOnceWith(false);
	document.dispatchEvent(new Event("visibilitychange"));
	expect(listenerFn).not.toHaveBeenCalled();
	hidden = true;
	document.dispatchEvent(new Event("visibilitychange"));
	expect(listenerFn).toHaveBeenCalledOnce();
	expect(simulationFn).toHaveBeenLastCalledWith(true);
	hidden = false;
	document.dispatchEvent(new Event("visibilitychange"));
	expect(simulationFn).toHaveBeenLastCalledWith(false);
	await Effect.runPromise(Scope.close(scope, Exit.void));
	hidden = true;
	document.dispatchEvent(new Event("visibilitychange"));
	expect(listenerFn).toHaveBeenCalledOnce();
	expect(simulationFn).toHaveBeenCalledTimes(3);
});
