// @vitest-environment jsdom
import { Effect, Exit, Scope } from "effect";
import { afterEach, expect, it, vi } from "vitest";
import { createBrowserRendererLifecycleFx } from "~/application-runtime/fx/createBrowserRendererLifecycleFx";
import { MyViewportMinimumWidth } from "~/my/constant/MyViewportMinimumWidth";

afterEach(() => vi.restoreAllMocks());
it("publishes complete independent pause reasons on change and retires both browser listeners", async () => {
	let hidden = false;
	let width = MyViewportMinimumWidth;
	vi.spyOn(document, "visibilityState", "get").mockImplementation(() =>
		hidden ? "hidden" : "visible",
	);
	vi.spyOn(window, "innerWidth", "get").mockImplementation(() => width);
	const lifecycle = Effect.runSync(createBrowserRendererLifecycleFx(MyViewportMinimumWidth));
	const scope = Effect.runSync(Scope.make());
	const listenerFn = vi.fn();
	await Effect.runPromise(
		lifecycle.subscribeSimulationPauseFx(listenerFn).pipe(Scope.provide(scope)),
	);
	width -= 1;
	window.dispatchEvent(new Event("resize"));
	window.dispatchEvent(new Event("resize"));
	hidden = true;
	document.dispatchEvent(new Event("visibilitychange"));
	width = MyViewportMinimumWidth;
	window.dispatchEvent(new Event("resize"));
	hidden = false;
	document.dispatchEvent(new Event("visibilitychange"));
	expect(listenerFn.mock.calls).toEqual([
		[
			{
				system: false,
				viewport: false,
			},
		],
		[
			{
				system: false,
				viewport: true,
			},
		],
		[
			{
				system: true,
				viewport: true,
			},
		],
		[
			{
				system: true,
				viewport: false,
			},
		],
		[
			{
				system: false,
				viewport: false,
			},
		],
	]);
	await Effect.runPromise(Scope.close(scope, Exit.void));
	width = 0;
	window.dispatchEvent(new Event("resize"));
	expect(listenerFn).toHaveBeenCalledTimes(5);
});
