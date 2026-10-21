import { resolvePath } from "@tanstack/react-router";
import { useTestEditorProjectSearch } from "~test/authoring-session/support/useTestEditorProjectSearch";
import { TestRendererLayer } from "~test/support/layer/TestRendererLayer";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
// @vitest-environment jsdom

import { RegistryContext, scheduleTask } from "@effect/atom-react";

import * as AtomRegistry from "effect/reactivity/AtomRegistry";
import { Effect } from "effect";
import { EditorUnsavedChangesOwnerAtom } from "~/authoring-session/atom/EditorUnsavedChangesOwnerAtom";
import { createEditorUnsavedChangesOwnerFx } from "~/authoring-session/fx/createEditorUnsavedChangesOwnerFx";
import { act, createElement, type ReactNode } from "react";
import {
	routeParamFn,
	editorNotesTestState as state,
} from "~test/project-note/support/EditorNotesFixture";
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

import { ProjectNotes } from "~/project-note/ui/ProjectNotes";
import { useProjectNotes } from "~/project-note/ui/useProjectNotes";

import { TranslationTestProvider } from "~test/support/TranslationTestProvider";

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);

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
