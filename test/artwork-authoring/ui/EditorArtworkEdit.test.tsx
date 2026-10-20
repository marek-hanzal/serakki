// @vitest-environment jsdom

import { Effect } from "effect";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { TestRendererLayer } from "~test/support/layer/TestRendererLayer";

beforeAll(() => {
	Effect.runSync(RendererRuntime.installFx(TestRendererLayer));
	RendererRuntime.runSync(Effect.void);
});
afterAll(() => RendererRuntime.dispose());

import { act, createElement, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => {
	let file: File | undefined;
	return {
		file,
	};
});

// Routed help has its own real-Router lifecycle proof; this fixture owns the preview URL.
vi.mock("~/authoring-shell/ui/EditorPageHelp", () => ({
	EditorPageHelp: () => null,
}));

vi.mock("~/resource-authoring/ui/useEditorVisualEditController", () => ({
	useEditorVisualEditController: () => ({
		currentUrl: "blob:canonical",
		dirty: true,
		error: undefined,
		file: state.file,
		title: "hero",
		projectId: "project",
		resourceFound: true,
		retainDraft: true,
		missing: false,
		canSave: true,
		canReplaceFile: true,
		saveFn: vi.fn().mockResolvedValue(true),
		discardFn: vi.fn().mockResolvedValue(undefined),
		saving: false,
		setFileFn: vi.fn(),
		setTitleFn: vi.fn(),
	}),
}));

vi.mock("~/authoring-shell/ui/EditorHistoryBackButton", () => ({
	EditorHistoryBackButton: () => null,
}));

vi.mock("~/authoring-shell/ui/useEditorShellNavigation", () => ({
	useEditorShellNavigation: () => ({
		enabled: true,
		canNavigateFn: () => true,
	}),
}));

vi.mock("~/authoring-shell/ui/EditorSectionNavigationSeparator", () => ({
	EditorSectionNavigationSeparator: () => null,
}));
vi.mock("~/authoring-shell/ui/EditorSectionNavigation", () => ({
	EditorSectionNavigation: ({ action }: { readonly action?: ReactNode }) => action,
}));

vi.mock("~/authoring-shell/ui/EditorSectionPage", () => ({
	EditorSectionPage: ({
		children,
		header,
	}: {
		readonly children?: ReactNode;
		readonly header?: ReactNode;
	}) => createElement("div", null, header, children),
}));

vi.mock("~/editor-control/ui/EditorFormContent", () => ({
	EditorFormContent: ({ children }: { readonly children?: ReactNode }) => children,
}));

import { TranslationTestProvider } from "~test/support/TranslationTestProvider";
import { EditorVisualEdit } from "~/resource-authoring/ui/EditorVisualEdit";

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);

const roots: Array<ReturnType<typeof createRoot>> = [];

afterEach(async () => {
	await act(async () => {
		for (const root of roots.splice(0)) root.unmount();
	});
	state.file = undefined;
	document.body.replaceChildren();
	vi.restoreAllMocks();
});

describe("EditorArtworkEdit", () => {
	it("owns the selected local PNG URL until unmount", async () => {
		const createObjectUrl = vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:selected");
		const revokeObjectUrl = vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
		const container = document.createElement("div");
		document.body.append(container);
		const root = createRoot(container);
		roots.push(root);
		state.file = new File(
			[
				"png",
			],
			"replacement.png",
			{
				type: "image/png",
			},
		);

		await act(async () =>
			root.render(
				createElement(
					TranslationTestProvider,
					null,
					createElement(EditorVisualEdit, {
						type: "artwork",
						filter: "all",
						query: "",
						resourceUid: "hero",
					}),
				),
			),
		);
		expect(createObjectUrl).toHaveBeenCalledWith(state.file);

		await act(async () => root.unmount());
		roots.pop();
		expect(revokeObjectUrl).toHaveBeenCalledWith("blob:selected");
	});
});
