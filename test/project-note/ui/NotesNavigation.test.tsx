// @vitest-environment jsdom

import { RegistryContext, scheduleTask } from "@effect/atom-react";
import {
	createMemoryHistory,
	createRootRoute,
	createRoute,
	createRouter,
	Outlet,
	RouterProvider,
} from "@tanstack/react-router";
import { Effect } from "effect";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";

vi.mock("~/authoring-session/ui/useEditorProject", async () => {
	const { editorNotesTestProject } = await import(
		"~test/project-note/support/EditorNotesFixture"
	);
	return {
		useEditorProject: () => editorNotesTestProject,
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
vi.mock("~/authoring-session/ui/ResourceUrlSession", () => ({
	useResourceUrl: () => undefined,
}));
vi.mock("motion/react", async () => import("~test/ui/support/motionReactMock"));

import { EditorUnsavedChangesOwnerAtom } from "~/authoring-session/atom/EditorUnsavedChangesOwnerAtom";
import { createEditorUnsavedChangesOwnerFx } from "~/authoring-session/fx/createEditorUnsavedChangesOwnerFx";
import { EditorUnsavedChangesDialog } from "~/authoring-shell/ui/EditorUnsavedChangesDialog";
import { useEditorNavigationBlocker } from "~/authoring-shell/ui/useEditorNavigationBlocker";
import { Route as NotesRoute } from "~/@routes/editor/$projectId/notes";
import { editorNotesTestState as state } from "~test/project-note/support/EditorNotesFixture";
import { TranslationTestProvider } from "~test/support/TranslationTestProvider";

const cleanups: Array<() => Promise<void>> = [];
afterEach(async () => {
	for (const cleanupFn of cleanups.splice(0).reverse()) await cleanupFn();
	vi.unstubAllGlobals();
});

const createFixtureFn = async () => {
	vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
	state.createFailures = 0;
	state.listFailures = 0;
	state.beforeCreateFn = undefined;
	state.notes = [
		{
			noteId: "note-one",
			projectId: "project-one",
			content: "Existing note",
			itemUids: [
				"water",
			],
			resourceUids: [],
			createdAtMs: 1,
			updatedAtMs: 1,
		},
	];
	vi.stubGlobal("serakki", {
		editor: {
			onProjectChangedFn: () => () => undefined,
		},
	});
	const registry = AtomRegistry.make({
		scheduleTask,
	});
	const owner = Effect.runSync(createEditorUnsavedChangesOwnerFx());
	registry.set(EditorUnsavedChangesOwnerAtom, owner);
	const Shell = () => {
		useEditorNavigationBlocker();
		return (
			<>
				<Outlet />
				<EditorUnsavedChangesDialog />
			</>
		);
	};
	const rootRoute = createRootRoute();
	const editor = createRoute({
		getParentRoute: () => rootRoute,
		path: "/editor/$projectId",
		component: Shell,
	});
	const notes = createRoute({
		getParentRoute: () => editor,
		path: "notes",
		component: NotesRoute.options.component,
	});
	const other = createRoute({
		getParentRoute: () => editor,
		path: "editor/items/list",
		component: () => <p>Other workspace</p>,
	});
	const router = createRouter({
		routeTree: rootRoute.addChildren([
			editor.addChildren([
				notes,
				other,
			]),
		]),
		history: createMemoryHistory({
			initialEntries: [
				"/editor/project-one/notes",
			],
		}),
	});
	await router.load();
	const host = document.createElement("div");
	document.body.append(host);
	const root = createRoot(host);
	cleanups.push(async () => {
		await act(async () => owner.decideFn("cancel"));
		await act(async () => root.unmount());
		registry.dispose();
		host.remove();
	});
	await act(async () =>
		root.render(
			<RegistryContext.Provider value={registry}>
				<TranslationTestProvider>
					<RouterProvider router={router} />
				</TranslationTestProvider>
			</RegistryContext.Provider>,
		),
	);
	await vi.waitFor(() => expect(host.querySelector('[data-ui="EditorNote"]')).not.toBeNull());
	const fieldFn = (mode: "create" | "edit") =>
		host.querySelector<HTMLTextAreaElement>(
			mode === "edit"
				? '[data-ui="EditorNote"] textarea'
				: '[data-ui="EditorNotesComposer"] textarea',
		)!;
	const changeFn = async (mode: "create" | "edit", value: string) =>
		act(async () => {
			const field = fieldFn(mode);
			Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(
				field,
				value,
			);
			field.dispatchEvent(
				new Event("input", {
					bubbles: true,
				}),
			);
		});
	const editFn = () =>
		act(async () =>
			host.querySelector<HTMLButtonElement>('[data-ui="EditorNoteEdit"]')!.click(),
		);
	return {
		host,
		owner,
		router,
		fieldFn,
		changeFn,
		editFn,
	};
};

it.each([
	"create",
	"edit",
] as const)("guards an unsaved Notes %s draft before routed departure", async (mode) => {
	const fixture = await createFixtureFn();
	if (mode === "edit") await fixture.editFn();
	await fixture.changeFn(mode, "Unsaved important note");
	let navigation: Promise<void> | undefined;
	await act(async () => {
		navigation = fixture.router.navigate({
			to: "/editor/$projectId/editor/items/list",
			params: {
				projectId: "project-one",
			},
		});
	});
	expect(fixture.owner.getSnapshotFn().promptOpen).toBe(true);
	expect(fixture.router.state.location.pathname).toBe("/editor/project-one/notes");
	await act(async () => fixture.owner.decideFn("cancel"));
	expect(fixture.fieldFn(mode).value).toBe("Unsaved important note");
	await act(async () => {
		navigation = fixture.router.navigate({
			to: "/editor/$projectId/editor/items/list",
			params: {
				projectId: "project-one",
			},
		});
	});
	await act(async () => fixture.owner.decideFn("discard"));
	await act(async () => {
		await navigation;
	});
	expect(fixture.router.state.location.pathname).toBe("/editor/project-one/editor/items/list");
	expect(state.notes.map((note) => note.content)).toEqual([
		"Existing note",
	]);
});

it("saves edited links and the composer in order, retaining the remaining draft after a failed leave save", async () => {
	const fixture = await createFixtureFn();
	await fixture.editFn();
	await act(async () =>
		fixture.host
			.querySelector<HTMLButtonElement>(
				'[data-ui="EditorNote"] [data-ui="EditorNoteUnlinkItem"]',
			)!
			.click(),
	);
	expect(fixture.owner.getSnapshotFn().hasDirtySession).toBe(true);
	await fixture.changeFn("create", "New draft");
	state.createFailures = 1;
	let navigation: Promise<void> | undefined;
	await act(async () => {
		navigation = fixture.router.navigate({
			to: "/editor/$projectId/editor/items/list",
			params: {
				projectId: "project-one",
			},
		});
	});
	await act(async () => fixture.owner.decideFn("save"));
	expect(fixture.owner.getSnapshotFn().error).toBeDefined();
	expect(fixture.owner.getSnapshotFn().promptOpen).toBe(true);
	expect(fixture.router.state.location.pathname).toBe("/editor/project-one/notes");
	expect(fixture.fieldFn("create").value).toBe("New draft");
	expect(state.notes).toHaveLength(1);
	expect(state.notes[0]).toMatchObject({
		noteId: "note-one",
		itemUids: [],
		content: "Existing note",
	});
	await act(async () => fixture.owner.decideFn("save"));
	await act(async () => {
		await navigation;
	});
	expect(fixture.router.state.location.pathname).toBe("/editor/project-one/editor/items/list");
	expect(state.notes.map((note) => note.content)).toEqual([
		"New draft",
		"Existing note",
	]);
	expect(fixture.owner.getSnapshotFn().hasDirtySession).toBe(false);
});
