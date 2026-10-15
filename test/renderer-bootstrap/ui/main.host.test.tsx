// @vitest-environment jsdom
import { beforeEach, expect, it, vi } from "vitest";
import type { RootContext } from "~/application-shell/context/RootContext";

const probes = vi.hoisted(() => ({
	browser: {
		host: "browser",
	},
	electron: {
		host: "electron",
	},
	browserLayerFn: vi.fn<(apiUrl: string) => unknown>(),
	electronLayerFn: vi.fn<(apiUrl: string) => unknown>(),
	installFn: vi.fn(),
	runFn: vi.fn().mockResolvedValue(undefined),
	disposeFn: vi.fn().mockResolvedValue(undefined),
	routerFn: vi.fn(),
	bootstrapFn: vi.fn(),
}));
vi.mock("~/createSerakkiRouterFx", async (importOriginal) => {
	const original = await importOriginal<typeof import("~/createSerakkiRouterFx")>();
	const { Effect } = await import("effect");
	return {
		...original,
		createSerakkiRouterFx: (context: RootContext) =>
			original
				.createSerakkiRouterFx(context)
				.pipe(Effect.tap((router) => Effect.sync(() => probes.routerFn(router)))),
	};
});
vi.mock("~/application-runtime/service/RendererRuntime", async () => {
	const { Effect, Scope } = await import("effect");
	return {
		RendererRuntime: {
			installFx: (layer: unknown) => {
				probes.installFn(layer);
				return Effect.void;
			},
			runPromise: probes.runFn,
			dispose: probes.disposeFn,
			scope: Scope.makeUnsafe(),
		},
	};
});
vi.mock("~/application-runtime/layer/BrowserRendererLayer", () => ({
	BrowserRendererLayer: probes.browserLayerFn,
}));
vi.mock("~/application-runtime/layer/ElectronRendererLayer", () => ({
	ElectronRendererLayer: probes.electronLayerFn,
}));
vi.mock("~/renderer-bootstrap/ui/bootstrapRendererFx", async () => {
	const { Effect } = await import("effect");
	return {
		bootstrapRendererFx: probes.bootstrapFn.mockReturnValue(Effect.void),
	};
});

beforeEach(() => {
	vi.resetModules();
	probes.browserLayerFn.mockReturnValue(probes.browser);
	probes.electronLayerFn.mockReturnValue(probes.electron);
	window.history.replaceState(null, "", "/editor/project/editor/items/list/?sort=name#draft");
	vi.spyOn(document, "URL", "get").mockReturnValue(
		"https://preview.serakki.test/editor/project/editor/items/list/?sort=name#draft",
	);
});

it("passes the physical document's same-origin API to the browser host", async () => {
	vi.stubEnv("VITE_SERAKKI_API_URL", undefined);
	vi.stubGlobal("serakki", undefined);
	const listeners = vi.spyOn(window, "addEventListener");
	try {
		await import("~/main");
		expect(probes.browserLayerFn).toHaveBeenCalledExactlyOnceWith(
			"https://preview.serakki.test/api",
		);
		expect(probes.electronLayerFn).not.toHaveBeenCalled();
		expect(probes.installFn).toHaveBeenCalledExactlyOnceWith(probes.browser);
		expect(probes.routerFn).toHaveBeenCalledOnce();
		expect(probes.bootstrapFn).toHaveBeenCalledExactlyOnceWith(
			probes.routerFn.mock.calls[0]?.[0],
		);
	} finally {
		for (const [type, listener, options] of listeners.mock.calls)
			if (type === "pagehide") window.removeEventListener(type, listener, options);
	}
});

it("does not admit an unknown descendant of the terminal path as a retired document", async () => {
	vi.stubEnv("VITE_SERAKKI_API_URL", "https://api.serakki.test/api");
	vi.stubGlobal("serakki", {});
	window.history.replaceState(null, "", "/session-replaced/extra");
	await import("~/main");
	expect(probes.installFn).toHaveBeenCalledExactlyOnceWith(probes.electron);
	expect(probes.bootstrapFn).toHaveBeenCalledExactlyOnceWith(probes.routerFn.mock.calls[0]?.[0]);
});

it("passes the configured API to the Electron host without replacing it with the document origin", async () => {
	vi.stubEnv("VITE_SERAKKI_API_URL", "https://api.serakki.test/api");
	vi.stubGlobal("serakki", {});
	await import("~/main");
	expect(probes.electronLayerFn).toHaveBeenCalledExactlyOnceWith("https://api.serakki.test/api");
	expect(probes.browserLayerFn).not.toHaveBeenCalled();
	expect(probes.installFn).toHaveBeenCalledExactlyOnceWith(probes.electron);
});
