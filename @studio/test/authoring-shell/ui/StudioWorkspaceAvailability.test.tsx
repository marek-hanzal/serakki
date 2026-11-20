// @vitest-environment jsdom

import { Context, Effect } from "effect";
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";
import { StudioProjectIdBuildView as Build } from "~studio/studio-entry/ui/StudioProjectIdBuildView";

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);
const admission = vi.hoisted(() => ({
	build: vi.fn(),
}));

vi.mock("~/application-runtime/service/RendererRuntime", () => ({
	RendererRuntime: {
		contextEffect: Effect.succeed(Context.empty()),
		runSync: Effect.runSync,
	},
}));
vi.mock("~studio/studio-build/ui/useStudioBuildController", () => ({
	useStudioBuildController: () => {
		admission.build();
		throw new Error("Unsupported Build controller mounted.");
	},
}));

const roots: Array<ReturnType<typeof createRoot>> = [];
afterEach(async () => {
	await act(async () => {
		for (const root of roots.splice(0)) root.unmount();
	});
	admission.build.mockClear();
});

it("rejects a restored Build route before its controller mounts", async () => {
	const root = createRoot(document.createElement("div"));
	roots.push(root);
	await act(async () => root.render(createElement(Build)));
	expect(admission.build).not.toHaveBeenCalled();
});
