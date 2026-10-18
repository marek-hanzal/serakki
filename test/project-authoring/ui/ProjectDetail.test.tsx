// @vitest-environment jsdom

import { Effect } from "effect";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { TestRendererLayer } from "~test/support/layer/TestRendererLayer";

beforeAll(() => Effect.runSync(RendererRuntime.installFx(TestRendererLayer)));
afterAll(() => RendererRuntime.dispose());

import { act, createElement, forwardRef, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
	edit: vi.fn(),
	exportProject: vi.fn(
		async (_projectId: string): Promise<unknown> => ({
			type: "success" as const,
			value: null,
		}),
	),
}));

// These isolated surfaces have no Shell; navigation admission is exercised by the actual-Shell suite.
vi.mock("~/authoring-shell/ui/EditorShell", () => ({
	useEditorShellNavigation: () => ({
		enabled: false,
		canNavigateFn: () => false,
	}),
}));

vi.mock("~/authoring-session/ui/useEditorProject", () => ({
	useEditorProject: () => ({
		projectId: "project",
		config: {
			meta: {
				title: "Project title",
			},
		},
	}),
}));

vi.mock("~/authoring-shell/ui/EditorHistoryBackButton", () => ({
	EditorHistoryBackButton: () => createElement("span"),
}));

vi.mock("~/project-authoring/ui/ProjectSectionLink", () => ({
	ProjectSectionLink: ({
		section,
	}: {
		readonly section: {
			readonly label: string;
		};
	}) => createElement("span", null, section.label),
}));

vi.mock("~/ui/ui/Button", () => ({
	PrimaryButtonLink: forwardRef<
		HTMLAnchorElement,
		{
			readonly children?: ReactNode;
		}
	>(({ children }, ref) =>
		createElement(
			"a",
			{
				href: "#edit",
				onClick: (event: MouseEvent) => {
					event.preventDefault();
					state.edit();
				},
				ref,
			},
			children,
		),
	),
}));

import { TranslationTestProvider } from "~test/support/TranslationTestProvider";
import { ProjectDetail } from "~/project-authoring/ui/ProjectDetail";

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);

const roots: Array<ReturnType<typeof createRoot>> = [];

afterEach(async () => {
	await act(async () => {
		for (const root of roots.splice(0)) root.unmount();
	});
	document.body.replaceChildren();
	state.edit.mockClear();
	state.exportProject.mockReset();
});

const renderDetail = async () => {
	const container = document.createElement("div");
	document.body.append(container);
	const root = createRoot(container);
	roots.push(root);
	Object.defineProperty(window, "serakki", {
		configurable: true,
		value: {
			editor: {
				exportJsonDirectoryFn: state.exportProject,
			},
		},
	});
	await act(async () => {
		root.render(
			<TranslationTestProvider>
				<ProjectDetail sectionId="general">
					<div>General detail</div>
				</ProjectDetail>
			</TranslationTestProvider>,
		);
	});
	return container;
};

describe("project detail", () => {
	it("opens the mounted Edit action with the unmodified E shortcut", async () => {
		state.exportProject.mockResolvedValue({
			type: "success",
			value: null,
		});
		const container = await renderDetail();

		window.dispatchEvent(
			new KeyboardEvent("keydown", {
				key: "e",
			}),
		);

		expect(state.edit).toHaveBeenCalledOnce();

		const exportButton = container.querySelector<HTMLButtonElement>(
			'[data-ui="EditorProjectExport"]',
		);
		expect(exportButton).not.toBeNull();
		await act(async () => exportButton?.click());
		expect(state.exportProject).toHaveBeenCalledWith("project");
	});

	it("shows a rejected source export and clears the error during a canceled retry", async () => {
		state.exportProject.mockResolvedValueOnce({
			type: "failure",
			error: {
				operation: "export-json-directory",
				message: "The export folder must be outside the open Editor project.",
			},
		});
		const container = await renderDetail();
		const exportButton = container.querySelector<HTMLButtonElement>(
			'[data-ui="EditorProjectExport"]',
		);
		if (exportButton === null) throw new Error("Missing Export action.");
		await act(async () => exportButton.click());
		await vi.waitFor(() =>
			expect(
				container.querySelector('[data-ui="EditorProjectExportError"]')?.textContent,
			).toBe("The export folder must be outside the open Editor project."),
		);
		expect(exportButton.disabled).toBe(false);

		let resolveRetry!: (value: unknown) => void;
		state.exportProject.mockImplementationOnce(
			() => new Promise((resolve) => (resolveRetry = resolve)),
		);
		await act(async () => exportButton.click());
		expect(exportButton.disabled).toBe(true);
		expect(container.querySelector('[data-ui="EditorProjectExportError"]')).toBeNull();
		await act(async () =>
			resolveRetry({
				type: "success",
				value: null,
			}),
		);
		expect(exportButton.disabled).toBe(false);
		expect(container.querySelector('[data-ui="EditorProjectExportError"]')).toBeNull();
	});
});
