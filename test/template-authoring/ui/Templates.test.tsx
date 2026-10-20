// @vitest-environment jsdom
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { act, createElement, type ButtonHTMLAttributes, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { editorTestConfig } from "~test/project-authoring/support/editorTestPayload";
import type { TemplateSchema } from "~/board-template/schema/TemplateSchema";
import { Templates } from "~/template-authoring/ui/Templates";

const state = vi.hoisted(() => {
	const project: {
		current:
			| {
					projectId: string;
					revision: number;
					config: ReturnType<typeof prepareGameConfigFn>;
			  }
			| undefined;
	} = {
		current: undefined,
	};
	return {
		project,
		navigate: vi.fn().mockResolvedValue(undefined),
	};
});

vi.mock("~/authoring-session/ui/useEditorProject", () => ({
	useEditorProject: () => state.project.current,
}));
vi.mock("@tanstack/react-router", () => ({
	useNavigate: () => state.navigate,
}));
vi.mock("~/template-authoring/ui/useTemplateCommands", () => ({
	useTemplateCommands: () => ({
		copyFn: async () => undefined,
	}),
}));
vi.mock("~/translation/ui/useTranslator", () => ({
	useTranslator: () => ({
		textFn: (text: string) => text,
	}),
}));
vi.mock("~/authoring-shell/ui/EditorHistoryBackButton", () => ({
	EditorHistoryBackButton: () => null,
}));
vi.mock("~/authoring-shell/ui/EditorPageHelp", () => ({
	EditorPageHelp: () => null,
}));
vi.mock("~/authoring-shell/ui/EditorSectionPage", () => ({
	EditorSectionPage: ({
		header,
		secondaryNavigation,
		children,
	}: {
		header: ReactNode;
		secondaryNavigation: ReactNode;
		children: ReactNode;
	}) => createElement("main", null, header, secondaryNavigation, children),
}));
vi.mock("~/authoring-shell/ui/EditorSectionBar", () => ({
	EditorSectionBar: ({ children }: { children: ReactNode }) => children,
}));

vi.mock("~/authoring-shell/ui/EditorSectionShortcutNavigation", () => ({
	EditorSectionShortcutNavigation: ({
		options,
		onChangeFn,
	}: {
		options: Array<{
			label: string;
			value: string;
		}>;
		onChangeFn: (value: string) => void;
	}) =>
		options.map((option) =>
			createElement(
				"button",
				{
					key: option.value,
					onClick: () => onChangeFn(option.value),
				},
				option.label,
			),
		),
}));
vi.mock("~/ui/ui/ButtonLink", () => ({
	ButtonLink: ({ children, to, params }: { children: ReactNode; to: string; params: unknown }) =>
		createElement(
			"a",
			{
				onClick: () =>
					state.navigate({
						to,
						params,
					}),
			},
			children,
		),
}));
vi.mock("~/ui/ui/PrimaryButtonLink", () => ({
	PrimaryButtonLink: ({ children }: { children: ReactNode }) =>
		createElement("a", null, children),
}));
vi.mock("~/ui/ui/LinkButton", () => ({
	LinkButton: (props: ButtonHTMLAttributes<HTMLButtonElement>) => createElement("button", props),
}));
vi.mock("~/ui/ui/SearchInput", () => ({
	SearchInput: ({
		value,
		onValueChangeFn,
	}: {
		readonly value: string;
		readonly onValueChangeFn: (value: string) => void;
	}) =>
		createElement("input", {
			value,
			onChange: (event) => onValueChangeFn(event.currentTarget.value),
		}),
}));
vi.mock("~/ui/ui/Status", () => ({
	Status: ({ title }: { title: string }) => createElement("p", null, title),
}));

const templateFn = (uid: string, title: string): TemplateSchema.Type => ({
	uid,
	title,
	width: 5,
	height: 4,
	board: [],
});

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
	Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);
	state.project.current = {
		projectId: "project",
		revision: 3,
		config: prepareGameConfigFn({
			...editorTestConfig,
			templates: [
				...editorTestConfig.templates!,
				templateFn("zeta", "Zeta"),
				templateFn("alpha", "Alpha"),
			],
		}),
	};
	state.navigate.mockClear();
	container = document.createElement("div");
	document.body.append(container);
	root = createRoot(container);
});

afterEach(async () => {
	await act(async () => root.unmount());
	container.remove();
});

it("keeps view intent while canonical reference publication and project replacement update the displayed exact identities", async () => {
	await act(async () => root.render(<Templates />));
	expect(
		[
			...container.querySelectorAll('[data-ui="TemplateList"] li a'),
		].map((entry) => entry.textContent?.trim()),
	).toEqual([
		"Alpha",
		"Initial",
		"Zeta",
	]);
	const initial = state.project.current;
	const input = container.querySelector("input");
	const setValueFn = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
	if (initial === undefined || input === null || setValueFn === undefined)
		throw new Error("Missing current catalog or search input.");
	await act(async () => {
		[
			...container.querySelectorAll("button"),
		]
			.find((button) => button.textContent === "Unused")
			?.click();
		setValueFn.call(input, "Alpha");
		input.dispatchEvent(
			new Event("input", {
				bubbles: true,
			}),
		);
	});
	expect(container.querySelector('[data-ui="TemplateList"]')?.textContent).toContain("Alpha");

	state.project.current = {
		...initial,
		revision: 4,
		config: prepareGameConfigFn({
			...editorTestConfig,
			templates: initial.config.templates,
			start: {
				...editorTestConfig.start,
				spaces: [
					{
						space: 0,
						templateUid: "alpha",
					},
				],
			},
		}),
	};
	await act(async () => root.render(<Templates />));
	expect(container.querySelector('[data-ui="TemplateList"]')).toBeNull();
	expect(input.value).toBe("Alpha");

	state.project.current = {
		projectId: "second",
		revision: 1,
		config: prepareGameConfigFn({
			...editorTestConfig,
			templates: [
				...editorTestConfig.templates!,
				templateFn("current-alpha", "Alpha current"),
			],
		}),
	};
	await act(async () => root.render(<Templates />));
	const current = container.querySelector<HTMLAnchorElement>('[data-ui="TemplateList"] li a');
	expect(current?.textContent).toBe("Alpha current");
	await act(async () => current?.click());
	expect(state.navigate).toHaveBeenLastCalledWith({
		to: "./templates/$templateUid/detail/$sectionId",
		params: {
			projectId: "second",
			templateUid: "current-alpha",
			sectionId: "general",
		},
	});
});
