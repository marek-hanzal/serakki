// @vitest-environment jsdom

import { Context, Effect } from "effect";
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";
import { EditorMcp } from "~/authoring-mcp/ui/EditorMcp";
import { createStudioProjectIdBuildViewFn } from "~/editor-entry/ui/createStudioProjectIdBuildViewFn";

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);
const admission = vi.hoisted(() => ({
	mcp: vi.fn(),
	build: vi.fn(),
}));

vi.mock("~/application-runtime/service/RendererRuntime", () => ({
	RendererRuntime: {
		contextEffect: Effect.succeed(Context.empty()),
		runSync: Effect.runSync,
	},
}));
vi.mock("~/authoring-mcp/ui/useEditorMcpOverviewController", () => ({
	useEditorMcpOverviewController: () => {
		admission.mcp();
		throw new Error("Unsupported MCP controller mounted.");
	},
}));
vi.mock("~/editor-build/ui/useEditorBuildController", () => ({
	useEditorBuildController: () => {
		admission.build();
		throw new Error("Unsupported Build controller mounted.");
	},
}));

const roots: Array<ReturnType<typeof createRoot>> = [];
afterEach(async () => {
	await act(async () => {
		for (const root of roots.splice(0)) root.unmount();
	});
	admission.mcp.mockClear();
	admission.build.mockClear();
});

it("rejects restored Build and MCP routes before required controllers mount", async () => {
	const Build = createStudioProjectIdBuildViewFn("/desktop/studio/$projectId/build").component;
	if (Build === undefined) throw new Error("Build route component missing.");
	const root = createRoot(document.createElement("div"));
	roots.push(root);
	await act(async () =>
		root.render(
			createElement(
				"div",
				null,
				createElement(Build),
				createElement(EditorMcp, {
					section: "server",
				}),
			),
		),
	);
	expect(admission.mcp).not.toHaveBeenCalled();
	expect(admission.build).not.toHaveBeenCalled();
});
