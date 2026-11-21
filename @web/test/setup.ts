import { vi } from "vitest";

// Product fixtures get the browser Worker transport without the website host; tests stub the global Worker.
vi.mock("~/game-worker/context/GameWorkerTransportFx", async () => {
	const { Context } = await import("effect");
	const { createBrowserGameWorkerTransportFx } = await import(
		"~web/game-worker/fx/createBrowserGameWorkerTransportFx"
	);
	return {
		GameWorkerTransportFx: Context.Reference("GameWorkerTransportFx", {
			defaultValue: () => createBrowserGameWorkerTransportFx,
		}),
	};
});
if (typeof window !== "undefined") {
	Object.defineProperty(window, "scrollTo", {
		configurable: true,
		value: () => undefined,
		writable: true,
	});
}

if (typeof HTMLCanvasElement !== "undefined") {
	Object.defineProperty(HTMLCanvasElement.prototype, "getContext", {
		configurable: true,
		value: () => null,
		writable: true,
	});
}
