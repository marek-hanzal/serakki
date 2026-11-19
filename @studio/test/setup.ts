import { vi } from "vitest";

vi.mock("~studio/image-processing/worker/NodeImageWorkerUrl", () => ({
	NodeImageWorkerUrl: new URL(
		"../.out/desktop/build/main/imageProcessing.worker.mjs",
		import.meta.url,
	),
}));

vi.mock("~studio/project-sql/worker/NodeProjectSqlWorkerUrl", () => ({
	NodeProjectSqlWorkerUrl: new URL(
		"../.out/desktop/build/main/projectSql.worker.mjs",
		import.meta.url,
	),
}));

// Product fixtures simulate the host with Worker stubs. Composition selects the fixture transport.
vi.mock("~/game-worker/context/GameWorkerTransportFx", async () => {
	const [{ Context, Effect }, { bindMessageWorkerTransportFn }] = await Promise.all([
		import("effect"),
		import("~/game-worker/fn/bindMessageWorkerTransportFn"),
	]);
	return {
		GameWorkerTransportFx: Context.Reference("GameWorkerTransportFx", {
			defaultValue: () => (sessionId: string) =>
				Effect.try(() =>
					bindMessageWorkerTransportFn(
						new Worker("serakki-engine-fixture", {
							type: "module",
							name: "Serakki Engine " + sessionId,
						}),
					),
				),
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
