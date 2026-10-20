// @vitest-environment jsdom
import { resolvePath } from "@tanstack/react-router";
import { useTestEditorProjectSearch } from "~test/authoring-session/support/useTestEditorProjectSearch";
import { TestRendererLayer } from "~test/support/layer/TestRendererLayer";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";

import { RegistryContext, scheduleTask } from "@effect/atom-react";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";
import { Effect } from "effect";
import { EditorUnsavedChangesOwnerAtom } from "~/authoring-session/atom/EditorUnsavedChangesOwnerAtom";
import { createEditorUnsavedChangesOwnerFx } from "~/authoring-session/fx/createEditorUnsavedChangesOwnerFx";
import { act, createElement, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterAll, beforeAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { routeParamFn } from "~test/project-note/support/EditorNotesFixture";

// Routed help has its own real-Router lifecycle proof; this fixture owns the domain state.
vi.mock("~/authoring-shell/ui/EditorPageHelp", () => ({
	EditorPageHelp: () => null,
}));

vi.mock("~/authoring-session/ui/useEditorProject", async () => {
	const { editorNotesTestProject } = await import(
		"~test/project-note/support/EditorNotesFixture"
	);
	return {
		useEditorProject: () => editorNotesTestProject,
	};
});
vi.mock("~/authoring-session/ui/useEditorProjectSearch", async () => {
	const { editorNotesTestProject } = await import(
		"~test/project-note/support/EditorNotesFixture"
	);
	return {
		useEditorProjectSearch: () => useTestEditorProjectSearch(editorNotesTestProject),
	};
});
vi.mock("~/project-note/atom/NoteCommandAtoms", async () => {
	const { EditorNotesTestCommandAtoms } = await import(
		"~test/project-note/support/EditorNotesFixture"
	);
	return {
		NoteCommandAtoms: EditorNotesTestCommandAtoms,
	};
});
vi.mock("~/authoring-session/ui/useResourceUrl", () => ({
	useResourceUrl: () => undefined,
}));
vi.mock("~/authoring-shell/ui/EditorHistoryBackButton", () => ({
	EditorHistoryBackButton: () => null,
}));
vi.mock("~/ui/ui/Button", async (importOriginalFn) => ({
	...(await importOriginalFn<typeof import("~/ui/ui/Button")>()),
}));
vi.mock("~/ui/ui/ButtonLink", async (importOriginalFn) => ({
	...(await importOriginalFn<typeof import("~/ui/ui/ButtonLink")>()),
	ButtonLink: ({
		children,
		params,
		search,
		to,
		from,
		...props
	}: {
		children: ReactNode;
		params: unknown;
		search: unknown;
		to: string;
		from?: string;
	} & Record<string, unknown>) =>
		createElement(
			"a",
			{
				...props,
				href: resolvePath(from ?? "/", to)
					.replace("$projectId", routeParamFn(params, "projectId"))
					.replace("$resourceUid", routeParamFn(params, "resourceUid")),
				"data-search": JSON.stringify(search),
			},
			children,
		),
}));
vi.mock("@tanstack/react-router", async (importOriginalFn) => ({
	...(await importOriginalFn<typeof import("@tanstack/react-router")>()),
	getRouteApi: () => ({
		useParams: () => ({
			projectId: "project-one",
			resourceUid: "asset-water",
		}),
		useSearch: () => ({
			filter: "unused",
			query: "asset",
		}),
	}),
	Link: ({ children }: { readonly children: ReactNode }) => createElement("a", {}, children),
}));
vi.mock("~/ui/ui/Tooltip", () => ({
	Tooltip: ({ children }: { readonly children: ReactNode }) => children,
}));
vi.mock("motion/react", async () => import("~test/ui/support/motionReactMock"));

import { createStudioProjectIdArtworkResourceUidDetailNotesViewFn } from "~/editor-entry/ui/createStudioProjectIdArtworkResourceUidDetailNotesViewFn";
import { StudioProjectIdNotesView as GlobalNotes } from "~/editor-entry/ui/StudioProjectIdNotesView";
import { editorNotesTestState as state } from "~test/project-note/support/EditorNotesFixture";
import { TranslationTestProvider } from "~test/support/TranslationTestProvider";

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);
const ArtworkNotesRoute = createStudioProjectIdArtworkResourceUidDetailNotesViewFn(
	"/desktop/studio/$projectId/artwork/$resourceUid/detail/notes",
);

const roots: Array<ReturnType<typeof createRoot>> = [];
const registries: Array<AtomRegistry.AtomRegistry> = [];

beforeEach(() => {
	Object.defineProperty(window, "serakki", {
		configurable: true,
		value: {
			editor: {
				onProjectChangedFn: () => () => undefined,
			},
		},
	});
	state.createFailures = 0;
	state.listFailures = 0;
	state.beforeCreateFn = undefined;
	state.nextNote = 2;
	state.notes = [];
});

afterEach(async () => {
	await act(async () => {
		for (const root of roots.splice(0)) root.unmount();
	});
	for (const registry of registries.splice(0)) registry.dispose();
	document.body.replaceChildren();
	Reflect.deleteProperty(window, "serakki");
	vi.restoreAllMocks();
});

const renderNotes = async (global = false) => {
	const component = global ? GlobalNotes : ArtworkNotesRoute.component;
	if (component === undefined) throw new Error("Missing Notes route.");
	const container = document.createElement("div");
	document.body.append(container);
	const root = createRoot(container);
	roots.push(root);
	const registry = AtomRegistry.make({
		scheduleTask,
	});
	registry.set(
		EditorUnsavedChangesOwnerAtom,
		Effect.runSync(createEditorUnsavedChangesOwnerFx()),
	);
	registries.push(registry);
	await act(async () =>
		root.render(
			createElement(
				TranslationTestProvider,
				null,
				createElement(
					RegistryContext.Provider,
					{
						value: registry,
					},
					createElement(component),
				),
			),
		),
	);
	return container;
};

const clickFn = async (element: Element | undefined | null) => {
	if (!(element instanceof HTMLElement)) throw new Error("Expected clickable control.");
	await act(async () => element.click());
};

const setContentFn = async (container: HTMLElement, value: string) => {
	const textarea = container.querySelector("textarea");
	if (textarea === null) throw new Error("Expected composer.");
	await act(async () => {
		Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")?.set?.call(
			textarea,
			value,
		);
		textarea.dispatchEvent(
			new Event("input", {
				bubbles: true,
			}),
		);
	});
};

const selectLinkFn = async (container: HTMLElement, kind: "Item" | "Resource", title: string) => {
	await clickFn(
		container.querySelector(
			`[data-ui="EditorNoteLinkPickers"] input[placeholder="Search link ${kind.toLowerCase()}…"]`,
		),
	);
	await clickFn(
		[
			...document.querySelectorAll('[data-ui="EditorSearchComboboxOption"]'),
		].find((option) => option.textContent?.includes(title)),
	);
};

const createNoteFn = async (container: HTMLElement) =>
	clickFn(
		[
			...container.querySelectorAll("button"),
		].find((button) => button.textContent === "Create note"),
	);

describe("resource Notes", () => {
	it("retains mixed links through failed filtered creation, preserves search, and removes only the current resource link", async () => {
		state.createFailures = 1;
		const container = await renderNotes();
		expect(
			container.querySelector<HTMLButtonElement>('[data-ui="EditorNoteUnlinkResource"]')
				?.disabled,
		).toBe(true);
		await setContentFn(container, "Art direction");
		await selectLinkFn(container, "Resource", "asset-wood");
		await selectLinkFn(container, "Item", "Water");
		await createNoteFn(container);
		expect(state.notes).toHaveLength(0);
		expect(container.querySelector("textarea")?.value).toBe("Art direction");
		expect(container.querySelectorAll('[data-ui="EditorNoteResourceLinks"] a')).toHaveLength(2);
		await createNoteFn(container);
		const created = state.notes[0];
		expect(created).toMatchObject({
			itemUids: [
				"water",
			],
			resourceUids: [
				"asset-water",
				"asset-wood",
			],
			content: "Art direction",
		});
		expect(container.querySelectorAll('[data-ui="EditorNote"]')).toHaveLength(1);
		const preview = container.querySelector<HTMLAnchorElement>(
			'[data-ui="EditorNote"] [data-ui="EditorNoteResourceLinks"] a',
		);
		expect(preview?.getAttribute("href")).toBe(
			"/desktop/studio/project-one/artwork/asset-water/detail/overview",
		);
		expect(JSON.parse(preview?.dataset.search ?? "null")).toEqual({
			filter: "unused",
			query: "asset",
		});
		await clickFn(
			container.querySelector('[data-ui="EditorNote"] [data-ui="EditorNoteUnlinkResource"]'),
		);
		expect(container.querySelector('[data-ui="EditorNote"]')).toBeNull();
		expect(state.notes[0]).toMatchObject({
			noteId: created.noteId,
			createdAtMs: created.createdAtMs,
			content: created.content,
			itemUids: [
				"water",
			],
			resourceUids: [
				"asset-wood",
			],
		});
		expect(state.notes[0].updatedAtMs).toBeGreaterThan(created.updatedAtMs);
	});

	it("renders a mixed note once globally and preserves resource links when an item is removed", async () => {
		state.notes = [
			{
				noteId: "mixed",
				projectId: "project-one",
				content: "Mixed",
				itemUids: [
					"water",
				],
				resourceUids: [
					"asset-water",
					"asset-wood",
				],
				createdAtMs: 1,
				updatedAtMs: 1,
			},
		];
		const container = await renderNotes(true);
		expect(container.querySelectorAll('[data-ui="EditorNote"]')).toHaveLength(1);
		expect(
			container.querySelectorAll(
				'[data-ui="EditorNote"] [data-ui="EditorNoteResourceLinks"] a',
			),
		).toHaveLength(2);
		const preview = container.querySelector<HTMLAnchorElement>(
			'[data-ui="EditorNote"] [data-ui="EditorNoteResourceLinks"] a',
		);
		expect(JSON.parse(preview?.dataset.search ?? "null")).toEqual({
			filter: "all",
			query: "asset-water",
		});
		await clickFn(
			container.querySelector('[data-ui="EditorNote"] [data-ui="EditorNoteUnlinkItem"]'),
		);
		expect(state.notes[0]).toMatchObject({
			itemUids: [],
			resourceUids: [
				"asset-water",
				"asset-wood",
			],
		});
	});

	it("keeps missing resource relationships visible and removable without a dangling navigation target", async () => {
		state.notes = [
			{
				noteId: "missing",
				projectId: "project-one",
				content: "Retained idea",
				itemUids: [],
				resourceUids: [
					"missing-asset",
				],
				createdAtMs: 1,
				updatedAtMs: 1,
			},
		];
		const container = await renderNotes(true);
		expect(
			container.querySelector('[data-ui="EditorNoteMissingResource"]')?.textContent,
		).toContain("missing-asset");
		expect(
			container.querySelector('[data-ui="EditorNote"] [data-ui="EditorNoteResourceLinks"] a'),
		).toBeNull();
		await clickFn(
			container.querySelector('[data-ui="EditorNote"] [data-ui="EditorNoteUnlinkResource"]'),
		);
		expect(state.notes[0]).toMatchObject({
			noteId: "missing",
			resourceUids: [],
			content: "Retained idea",
		});
	});
});

beforeAll(() => {
	Effect.runSync(RendererRuntime.installFx(TestRendererLayer));
	RendererRuntime.runSync(Effect.void);
});
afterAll(() => RendererRuntime.dispose());

// Routed action admission is covered by the lifecycle suite; this fixture owns draft/settlement behavior.
vi.mock("~/authoring-shell/ui/useEditorFormNavigation", () => ({
	useEditorFormNavigation: () => ({
		canActFn: () => true,
	}),
}));
