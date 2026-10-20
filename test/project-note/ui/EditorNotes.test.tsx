import { resolvePath } from "@tanstack/react-router";
import { useTestEditorProjectSearch } from "~test/authoring-session/support/useTestEditorProjectSearch";
import { TestRendererLayer } from "~test/support/layer/TestRendererLayer";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
// @vitest-environment jsdom

import { detectPlatform } from "@tanstack/react-hotkeys";
import { RegistryContext, scheduleTask } from "@effect/atom-react";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";
import { Effect } from "effect";
import { EditorUnsavedChangesOwnerAtom } from "~/authoring-session/atom/EditorUnsavedChangesOwnerAtom";
import { createEditorUnsavedChangesOwnerFx } from "~/authoring-session/fx/createEditorUnsavedChangesOwnerFx";
import { act, createElement, type ReactNode } from "react";
import { routeParamFn } from "~test/project-note/support/EditorNotesFixture";
import { createRoot } from "react-dom/client";
import { afterAll, beforeAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";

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
vi.mock("~/authoring-session/ui/useResourceUrl", () => ({
	useResourceUrl: () => undefined,
}));
vi.mock("@tanstack/react-router", async (importOriginalFn) => ({
	...(await importOriginalFn<typeof import("@tanstack/react-router")>()),
	Link: ({
		children,
		params,
		to,
		from,
		...props
	}: {
		children: ReactNode;
		params: unknown;
		to: string;
		from?: string;
	} & Record<string, unknown>) =>
		createElement(
			"a",
			{
				...props,
				href: resolvePath(from ?? "/", to)
					.replace("$projectId", routeParamFn(params, "projectId"))
					.replace("$itemUid", routeParamFn(params, "itemUid"))
					.replace("$sectionId", routeParamFn(params, "sectionId")),
			},
			children,
		),
}));
vi.mock("~/project-note/atom/NoteCommandAtoms", async () => {
	const { EditorNotesTestCommandAtoms } = await import(
		"~test/project-note/support/EditorNotesFixture"
	);
	return {
		NoteCommandAtoms: EditorNotesTestCommandAtoms,
	};
});
vi.mock("~/authoring-shell/ui/EditorHistoryBackButton", () => ({
	EditorHistoryBackButton: () => null,
}));
vi.mock("~/ui/ui/Tooltip", () => ({
	Tooltip: ({
		children,
		content,
	}: {
		readonly children: React.ReactNode;
		readonly content: React.ReactNode;
	}) => (
		<span>
			{children}
			<span hidden>{content}</span>
		</span>
	),
}));
vi.mock("motion/react", async () => import("~test/ui/support/motionReactMock"));

import { StudioProjectIdNotesView as EditorNotes } from "~/editor-entry/ui/StudioProjectIdNotesView";
import { EditorProjectAtom } from "~/authoring-session/atom/EditorProjectAtom";
import { ProjectNotes } from "~/project-note/ui/ProjectNotes";
import { useProjectNotes } from "~/project-note/ui/useProjectNotes";
import {
	editorNotesTestProject,
	editorNotesTestState as state,
} from "~test/project-note/support/EditorNotesFixture";
import { TranslationTestProvider } from "~test/support/TranslationTestProvider";

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);

const roots: Array<ReturnType<typeof createRoot>> = [];
const registries: Array<AtomRegistry.AtomRegistry> = [];
let projectChangedFn: ((projectId: string) => void) | undefined;

beforeEach(() => {
	projectChangedFn = undefined;
	Object.defineProperty(window, "serakki", {
		configurable: true,
		value: {
			editor: {
				onProjectChangedFn: (listenerFn: (projectId: string) => void) => {
					projectChangedFn = listenerFn;
					return () => {
						projectChangedFn = undefined;
					};
				},
			},
		},
	});
	state.createFailures = 0;
	state.listFailures = 0;
	state.beforeCreateFn = undefined;
	state.nextNote = 2;
	state.notes = [
		{
			noteId: "note-one",
			projectId: "project-one",
			content: "Existing note",
			itemUids: [],
			resourceUids: [],
			createdAtMs: 1,
			updatedAtMs: 1,
		},
	];
});

afterEach(async () => {
	await act(async () => {
		for (const root of roots.splice(0)) root.unmount();
	});
	document.body.replaceChildren();
	for (const registry of registries.splice(0)) registry.dispose();
	Reflect.deleteProperty(window, "serakki");
});

const ItemNotes = ({ itemUid }: { readonly itemUid: string }) => {
	const collection = useProjectNotes("project-one");
	return (
		<ProjectNotes
			defaultResourceUids={[]}
			collection={collection}
			notes={collection.notes.filter((note) => note.itemUids.includes(itemUid))}
			requiredCurrentItemUid={itemUid}
			defaultItemUids={[
				itemUid,
			]}
		/>
	);
};

const renderNotes = async (itemUid?: string) => {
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
					itemUid === undefined
						? createElement(EditorNotes)
						: createElement(ItemNotes, {
								itemUid,
							}),
				),
			),
		),
	);
	return container;
};

const changeTextarea = async (textarea: HTMLTextAreaElement, value: string) => {
	await act(async () => {
		const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")?.set;
		if (setter === undefined) throw new Error("Textarea value setter is unavailable.");
		setter.call(textarea, value);
		textarea.dispatchEvent(
			new Event("input", {
				bubbles: true,
			}),
		);
	});
};

const click = async (element: Element | null) => {
	if (!(element instanceof HTMLElement)) throw new Error("Expected a clickable element.");
	await act(async () => element.click());
};

describe("EditorNotes", () => {
	it("keeps an unavailable linked UID removable while editing a retained note", async () => {
		state.notes[0].itemUids = [
			"missing-item",
		];
		const container = await renderNotes();
		expect(container.querySelector('[data-ui="EditorNoteMissingItem"]')?.textContent).toContain(
			"missing-item",
		);
		expect(container.querySelector('[data-ui="EditorNoteItemLink"]')).toBeNull();
		await click(container.querySelector('[data-ui="EditorNoteEdit"]'));
		await click(
			container.querySelector('[data-ui="EditorNote"] [data-ui="EditorNoteUnlinkItem"]'),
		);
		const editor = container.querySelector('[data-ui="EditorNote"] textarea');
		if (editor === null) throw new Error("Expected the mounted note editor.");
		await act(async () => {
			editor.dispatchEvent(
				new KeyboardEvent("keydown", {
					key: "s",
					code: "KeyS",
					bubbles: true,
					cancelable: true,
					metaKey: detectPlatform() === "mac",
					ctrlKey: detectPlatform() !== "mac",
				}),
			);
		});
		expect(state.notes[0]).toMatchObject({
			itemUids: [],
			resourceUids: [],
			content: "Existing note",
			noteId: "note-one",
		});
	});
	it("creates from an item tab with its required UID and unlinks only that relationship", async () => {
		const container = await renderNotes("water");
		const requiredUnlink = container.querySelector<HTMLButtonElement>(
			'[data-ui="EditorNoteUnlinkItem"]',
		);
		expect(requiredUnlink?.disabled).toBe(true);
		const composer = container.querySelector<HTMLTextAreaElement>("textarea");
		if (composer === null) throw new Error("Missing composer.");
		await changeTextarea(composer, "Water design");
		await click(container.querySelector('[data-ui="EditorSearchComboboxInput"]'));
		await click(document.querySelector('[data-ui="EditorSearchComboboxOption"]'));
		await click(
			[
				...container.querySelectorAll("button"),
			].find((button) => button.textContent === "Create note") ?? null,
		);
		const created = state.notes[0];
		expect(created.itemUids).toEqual([
			"water",
			"wood",
		]);
		expect(container.querySelectorAll('[data-ui="EditorNote"]')).toHaveLength(1);
		await click(
			container.querySelector('[data-ui="EditorNote"] [data-ui="EditorNoteUnlinkItem"]'),
		);
		expect(container.querySelector('[data-ui="EditorNote"]')).toBeNull();
		expect(state.notes[0]).toMatchObject({
			noteId: created.noteId,
			content: created.content,
			itemUids: [
				"wood",
			],
			createdAtMs: created.createdAtMs,
		});
		expect(state.notes[0].updatedAtMs).toBeGreaterThan(created.updatedAtMs);
	});

	it("uses the searchable selector to attach stable UIDs and opens the renamed item's Notes by UID", async () => {
		const container = await renderNotes();
		const composer = container.querySelector<HTMLTextAreaElement>("textarea");
		if (composer === null) throw new Error("Missing composer.");
		await changeTextarea(composer, "Shared design");
		const picker = container.querySelector('[data-ui="EditorSearchComboboxInput"]');
		await click(picker);
		await click(
			[
				...document.querySelectorAll('[data-ui="EditorSearchComboboxOption"]'),
			].find((option) => option.textContent?.includes("Water")) ?? null,
		);
		await click(
			[
				...container.querySelectorAll("button"),
			].find((button) => button.textContent === "Create note") ?? null,
		);
		expect(state.notes[0].itemUids).toEqual([
			"water",
		]);
		const preview = container.querySelector<HTMLAnchorElement>(
			'[data-ui="EditorNote"] [data-ui="EditorNoteItemLink"]',
		);
		expect(preview?.textContent).toContain("Water");
		expect(preview?.getAttribute("href")).toBe(
			"/desktop/studio/project-one/editor/items/water/detail/notes",
		);
	});

	it("refreshes pruned relationships on a local canonical project commit without an MCP event", async () => {
		state.notes[0].itemUids = [
			"water",
		];
		const container = await renderNotes();
		expect(
			container.querySelector('[data-ui="EditorNote"] [data-ui="EditorNoteItemLink"]'),
		).not.toBeNull();
		state.notes[0] = {
			...state.notes[0],
			itemUids: [],
			resourceUids: [],
			updatedAtMs: 2,
		};
		await act(async () => {
			registries[0].set(EditorProjectAtom("project-one"), {
				project: {
					...editorNotesTestProject,
					revision: 2,
				},
			});
		});
		expect(
			container.querySelector('[data-ui="EditorNote"] [data-ui="EditorNoteItemLink"]'),
		).toBeNull();
		expect(container.querySelector('[data-ui="EditorNote"]')?.textContent).toContain(
			"Existing note",
		);
	});
	it("clears an initial Notes read failure after explicit Retry succeeds", async () => {
		state.listFailures = 1;
		const container = await renderNotes();
		expect(container.textContent).toContain("Notes could not be loaded.");
		await click(
			[
				...container.querySelectorAll("button"),
			].find((button) => button.textContent === "Retry loading notes") ?? null,
		);
		expect(container.textContent).toContain("Existing note");
		expect(container.textContent).not.toContain("Notes could not be loaded.");
	});

	it("clears a failed initial read when a later host invalidation succeeds", async () => {
		state.listFailures = 1;
		const container = await renderNotes();
		expect(container.textContent).toContain("Notes could not be loaded.");
		await act(async () => projectChangedFn?.("project-one"));
		expect(container.textContent).toContain("Existing note");
		expect(container.textContent).not.toContain("Notes could not be loaded.");
	});

	it("offers Retry after a failed change subscription and restores both loading and invalidation", async () => {
		let attempts = 0;
		Object.defineProperty(window, "serakki", {
			configurable: true,
			value: {
				editor: {
					onProjectChangedFn: (listenerFn: (projectId: string) => void) => {
						if (attempts++ === 0) throw new Error("Subscription unavailable");
						projectChangedFn = listenerFn;
						return () => {
							projectChangedFn = undefined;
						};
					},
				},
			},
		});
		const container = await renderNotes();
		expect(container.textContent).not.toContain("Loading notes…");
		await click(
			[
				...container.querySelectorAll("button"),
			].find((button) => button.textContent === "Retry loading notes") ?? null,
		);
		expect(container.textContent).toContain("Existing note");
		expect(attempts).toBe(2);
		state.notes = [
			{
				...state.notes[0],
				content: "Invalidation restored",
				updatedAtMs: 2,
			},
		];
		await act(async () => projectChangedFn?.("project-one"));
		expect(container.textContent).toContain("Invalidation restored");
	});

	it.each([
		false,
		true,
	])("settles create before MCP refresh and retains failure: %s", async (failCreate) => {
		state.createFailures = failCreate ? 1 : 0;
		let completeCreateFn: (() => void) | undefined;
		const createGate = new Promise<void>((resolveFn) => {
			completeCreateFn = resolveFn;
		});
		state.beforeCreateFn = () => createGate;
		const container = await renderNotes();
		const composer = container.querySelector<HTMLTextAreaElement>("textarea");
		if (composer === null) throw new Error("Missing note composer.");
		await changeTextarea(composer, "Pending note");
		const createButton = [
			...container.querySelectorAll("button"),
		].find((button) => button.textContent === "Create note");
		await click(createButton ?? null);
		await act(async () => projectChangedFn?.("project-one"));

		expect(composer.value).toBe("Pending note");
		expect(createButton?.disabled).toBe(true);
		expect(state.notes).toHaveLength(1);

		await act(async () => completeCreateFn?.());
		if (failCreate) {
			expect(composer.value).toBe("Pending note");
			expect(container.textContent).toContain("Note could not be saved.");
			expect(state.notes).toHaveLength(1);
			return;
		}
		expect(state.notes[0]?.content).toBe("Pending note");
		expect(container.querySelector('[data-ui="EditorNote"]')?.textContent).toContain(
			"Pending note",
		);
		expect(composer.value).toBe("");
	});

	it("renders stored note content as Markdown without embedded HTML", async () => {
		state.notes[0] = {
			...state.notes[0],
			content:
				"**Bold idea**\n\n- First thought\n- Second thought\n\n<script>unsafe</script>",
		};
		const container = await renderNotes();
		await act(async () =>
			vi.waitFor(() => expect(container.textContent).toContain("Bold idea")),
		);

		const markdown = container.querySelector('[data-ui="EditorNote"] [data-ui="Markdown"]');
		expect(markdown?.querySelector("strong")?.textContent).toBe("Bold idea");
		expect(
			[
				...container.querySelectorAll('[data-ui="EditorNote"] li'),
			].map((item) => item.textContent),
		).toEqual([
			"First thought",
			"Second thought",
		]);
		expect(markdown?.querySelector("script")).toBeNull();
	});

	it("keeps a failed create draft available for retry", async () => {
		state.createFailures = 1;
		const container = await renderNotes();
		await act(async () =>
			vi.waitFor(() => expect(container.textContent).toContain("Existing note")),
		);
		const composer = container.querySelector<HTMLTextAreaElement>("textarea");
		if (composer === null) throw new Error("Missing note composer.");
		await changeTextarea(composer, "Retry me");
		const createButton = [
			...container.querySelectorAll("button"),
		].find((button) => button.textContent === "Create note");

		await click(createButton ?? null);
		await act(async () =>
			vi.waitFor(() => expect(container.textContent).toContain("Note could not be saved.")),
		);
		expect(composer.value).toBe("Retry me");

		await click(createButton ?? null);
		await act(async () =>
			vi.waitFor(() => expect(container.textContent).toContain("Retry me")),
		);
		expect(composer.value).toBe("");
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
