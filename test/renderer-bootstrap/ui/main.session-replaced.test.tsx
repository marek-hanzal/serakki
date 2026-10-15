// @vitest-environment jsdom

import { beforeEach, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
	installFn: vi.fn(),
	runFn: vi.fn(),
	bootstrapFn: vi.fn(),
	renderFn: vi.fn(),
}));
vi.mock("~/application-runtime/service/RendererRuntime", () => ({
	RendererRuntime: {
		installFx: mocks.installFn,
		runPromise: mocks.runFn,
	},
}));
vi.mock("~/application-runtime/layer/BrowserRendererLayer", () => ({
	BrowserRendererLayer: {},
}));
vi.mock("~/application-runtime/layer/ElectronRendererLayer", () => ({
	ElectronRendererLayer: {},
}));
vi.mock("~/renderer-bootstrap/ui/bootstrapRendererFx", () => ({
	bootstrapRendererFx: mocks.bootstrapFn,
}));
vi.mock("react-dom/client", () => ({
	createRoot: () => ({
		render: mocks.renderFn,
	}),
}));

beforeEach(() => {
	vi.resetModules();
	vi.clearAllMocks();
	window.history.replaceState(null, "", "/session-replaced/?source=other-tab#retired");
	document.body.innerHTML = '<div id="root"></div>';
});

it.each([
	"browser",
	"electron",
])(
	"reloads the terminal URL in %s without acquiring a host or reclaiming the active tab",
	async (host) => {
		const forceCloseFn = vi.fn();
		Object.defineProperty(window, "serakki", {
			configurable: true,
			value:
				host === "browser"
					? undefined
					: {
							lifecycle: {
								forceCloseFn,
							},
						},
		});
		await import("~/main");
		const { SessionReplacedView } = await import("~/application-shell/ui/SessionReplacedView");
		expect(mocks.installFn).not.toHaveBeenCalled();
		expect(mocks.runFn).not.toHaveBeenCalled();
		expect(mocks.bootstrapFn).not.toHaveBeenCalled();
		expect(mocks.renderFn).toHaveBeenCalledExactlyOnceWith(
			expect.objectContaining({
				type: SessionReplacedView,
			}),
		);
		expect(forceCloseFn).not.toHaveBeenCalled();
	},
);
