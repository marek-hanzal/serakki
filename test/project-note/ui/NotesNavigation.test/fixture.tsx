import { useTestEditorProjectSearch } from "~test/authoring-session/support/useTestEditorProjectSearch";
import { ElectronRendererLayer } from "~/application-runtime/layer/ElectronRendererLayer";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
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
import { afterAll, beforeAll, afterEach, expect, vi } from "vitest";

vi.mock("~/authoring-session/ui/useEditorProject", async () => {
	const { editorNotesTestProject } = await import(
		"~test/project-note/support/EditorNotesFixture"
	);
	return {
		useEditorProject: () => editorNotesTestProject,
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
vi.mock("~/authoring-session/ui/ResourceUrlSession", () => ({
	useResourceUrl: () => undefined,
}));
vi.mock("motion/react", async () => import("~test/ui/support/motionReactMock"));

import { EditorUnsavedChangesOwnerAtom } from "~/authoring-session/atom/EditorUnsavedChangesOwnerAtom";
import { createEditorUnsavedChangesOwnerFx } from "~/authoring-session/fx/createEditorUnsavedChangesOwnerFx";
import { EditorUnsavedChangesDialog } from "~/authoring-shell/ui/EditorUnsavedChangesDialog";
import { useEditorNavigationBlocker } from "~/authoring-shell/ui/useEditorNavigationBlocker";
import { Route as ArtworkNotesRoute } from "~/@routes/editor/$projectId/artwork/$resourceUid/detail/notes";
import { Route as ItemDetailRoute } from "~/@routes/editor/$projectId/editor/items/$itemUid/detail/$sectionId";
import { Route as NotesRoute } from "~/@routes/editor/$projectId/notes";
import { editorNotesTestState as state } from "~test/project-note/support/EditorNotesFixture";
import { TranslationTestProvider } from "~test/support/TranslationTestProvider";

const cleanups: Array<() => Promise<void>> = [];
afterEach(async () => {
	for (const cleanupFn of cleanups.splice(0).reverse()) await cleanupFn();
	vi.unstubAllGlobals();
});

export const createFixtureFn = async (scope: "global" | "item" | "resource" = "global") => {
	vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
	state.createFailures = 0;
	state.listFailures = 0;
	state.beforeCreateFn = undefined;
	state.beforeUpdateFn = undefined;
	state.nextNote = 2;
	state.notes = [
		{
			noteId: "note-one",
			projectId: "project-one",
			content: "Existing note",
			itemUids: [
				"water",
			],
			resourceUids: [
				"asset-water",
			],
			createdAtMs: 1,
			updatedAtMs: 1,
		},
	];
	let projectChangedFn: ((projectId: string) => void) | undefined;
	vi.stubGlobal("serakki", {
		editor: {
			onProjectChangedFn: (listenerFn: (projectId: string) => void) => {
				projectChangedFn = listenerFn;
				return () => {
					projectChangedFn = undefined;
				};
			},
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
	const resourceNotes = createRoute({
		getParentRoute: () => editor,
		path: "artwork/$resourceUid/detail/notes",
		component: ArtworkNotesRoute.options.component,
	});
	const itemNotes = createRoute({
		getParentRoute: () => editor,
		path: "editor/items/$itemUid/detail/$sectionId",
		component: ItemDetailRoute.options.component,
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
				resourceNotes,
				itemNotes,
				other,
			]),
		]),
		history: createMemoryHistory({
			initialEntries: [
				{
					global: "/editor/project-one/notes",
					item: "/editor/project-one/editor/items/water/detail/notes",
					resource: "/editor/project-one/artwork/asset-water/detail/notes",
				}[scope],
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
		refreshFn: () =>
			act(async () => {
				if (projectChangedFn === undefined)
					throw new Error("Notes refresh listener is missing.");
				projectChangedFn("project-one");
			}),
		clickNoteFn: (label: string) =>
			act(async () => {
				const button = Array.from(
					host.querySelectorAll<HTMLButtonElement>('[data-ui="EditorNote"] button'),
				).find((button) => button.textContent === label);
				if (button === undefined) throw new Error(`Missing Note control: ${label}`);
				button.click();
			}),
	};
};

beforeAll(() => {
	Effect.runSync(RendererRuntime.installFx(ElectronRendererLayer));
	RendererRuntime.runSync(Effect.void);
});
afterAll(() => RendererRuntime.dispose());
