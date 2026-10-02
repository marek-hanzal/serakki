// @vitest-environment jsdom

import { Effect } from "effect";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { ElectronRendererLayer } from "~/application-runtime/layer/ElectronRendererLayer";

beforeAll(() => {
	Effect.runSync(RendererRuntime.installFx(ElectronRendererLayer));
	RendererRuntime.runSync(Effect.void);
});
afterAll(() => RendererRuntime.dispose());

import { act, createElement, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => {
	let titleError: string | undefined;
	let file: File | undefined;
	let fileError: string | undefined;
	return {
		titleError,
		file,
		fileError,
	};
});

vi.mock("~/resource-authoring/ui/useEditorVisualEditController", () => ({
	useEditorVisualEditController: () => ({
		titleError: state.titleError,
		currentUrl: "blob:canonical",
		dirty: true,
		error: undefined,
		file: state.file,
		fileError: state.fileError,
		title: "hero",
		projectId: "project",
		resourceFound: true,
		retainDraft: true,
		missing: false,
		canSave: true,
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

vi.mock("~/authoring-shell/ui/EditorSectionNavigation", () => ({
	EditorSectionNavigationSeparator: () => null,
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
	state.titleError = undefined;
	state.fileError = undefined;
	document.body.replaceChildren();
	vi.restoreAllMocks();
});

describe("EditorArtworkEdit", () => {
	it("targets draft validation at the exact artwork control", async () => {
		state.titleError = "Enter a value.";
		state.fileError = "Choose a valid PNG.";
		const container = document.createElement("div");
		document.body.append(container);
		const root = createRoot(container);
		roots.push(root);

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

		expect(container.querySelector('input[data-ui-invalid="true"]')).not.toBeNull();
		expect(
			container
				.querySelector('button[data-ui="EditorArtworkImageDropZone"]')
				?.getAttribute("data-ui-invalid"),
		).toBe("true");
	});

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
