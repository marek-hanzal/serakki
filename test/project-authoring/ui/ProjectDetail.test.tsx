// @vitest-environment jsdom

import { act, createElement, forwardRef, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
	edit: vi.fn(),
}));

// Routed help has its own real-Router lifecycle proof; this fixture owns the mounted Edit action.
vi.mock("~/authoring-shell/ui/EditorPageHelp", () => ({
	EditorPageHelp: () => null,
}));

// The mounted Edit action borrows open Shell admission; command exclusion has an actual-Shell suite.
vi.mock("~/authoring-shell/ui/useEditorShellNavigation", () => ({
	useEditorShellNavigation: () => ({
		enabled: true,
		canNavigateFn: () => true,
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

vi.mock("~/project-authoring/ui/ProjectSourceExport", () => ({
	ProjectSourceExport: () => null,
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

vi.mock("~/ui/ui/PrimaryButtonLink", () => ({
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
});

const renderDetail = async () => {
	const container = document.createElement("div");
	document.body.append(container);
	const root = createRoot(container);
	roots.push(root);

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
		await renderDetail();

		window.dispatchEvent(
			new KeyboardEvent("keydown", {
				key: "e",
			}),
		);

		expect(state.edit).toHaveBeenCalledOnce();
	});
});
