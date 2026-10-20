import { useTestEditorProjectSearch } from "~test/authoring-session/support/useTestEditorProjectSearch";
import { TestRendererLayer } from "~test/support/layer/TestRendererLayer";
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
vi.mock("motion/react", async () => import("~test/ui/support/motionReactMock"));
// This fixture owns Notes draft blocking; Back's Shell admission is covered by its lifecycle suite.
vi.mock("~/authoring-shell/ui/EditorHistoryBackButton", () => ({
	EditorHistoryBackButton: () => null,
}));

import { EditorUnsavedChangesOwnerAtom } from "~/authoring-session/atom/EditorUnsavedChangesOwnerAtom";
import { createEditorUnsavedChangesOwnerFx } from "~/authoring-session/fx/createEditorUnsavedChangesOwnerFx";

import { EditorShell } from "~/authoring-shell/ui/EditorShell";
import { EditorHostNavigationProvider } from "~/authoring-shell/ui/EditorHostNavigationProvider";
import { createStudioProjectIdArtworkResourceUidDetailNotesViewFn } from "~/editor-entry/ui/createStudioProjectIdArtworkResourceUidDetailNotesViewFn";
import { createStudioProjectIdEditorItemsItemUidDetailSectionIdViewFn } from "~/editor-entry/ui/createStudioProjectIdEditorItemsItemUidDetailSectionIdViewFn";
import { StudioProjectIdNotesView as Notes } from "~/editor-entry/ui/StudioProjectIdNotesView";
import { editorNotesTestState as state } from "~test/project-note/support/EditorNotesFixture";
import { TranslationTestProvider } from "~test/support/TranslationTestProvider";

const ArtworkNotesRoute = createStudioProjectIdArtworkResourceUidDetailNotesViewFn(
	"/desktop/studio/$projectId/artwork/$resourceUid/detail/notes",
);
const ItemDetailRoute = createStudioProjectIdEditorItemsItemUidDetailSectionIdViewFn(
	"/desktop/studio/$projectId/editor/items/$itemUid/detail/$sectionId",
);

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
		return (
			<EditorHostNavigationProvider
				value={{
					leaveFn: async () => undefined,
				}}
			>
				<EditorShell>
					<Outlet />
				</EditorShell>
			</EditorHostNavigationProvider>
		);
	};
	const rootRoute = createRootRoute();
	const editor = createRoute({
		getParentRoute: () => rootRoute,
		path: "/desktop/studio/$projectId",
		component: Shell,
	});
	const notes = createRoute({
		getParentRoute: () => editor,
		path: "notes",
		component: Notes,
	});
	const resourceNotes = createRoute({
		getParentRoute: () => editor,
		path: "artwork/$resourceUid/detail/notes",
		component: ArtworkNotesRoute.component,
	});
	const itemNotes = createRoute({
		getParentRoute: () => editor,
		path: "editor/items/$itemUid/detail/$sectionId",
		component: ItemDetailRoute.component,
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
					global: "/desktop/studio/project-one/notes",
					item: "/desktop/studio/project-one/editor/items/water/detail/notes",
					resource: "/desktop/studio/project-one/artwork/asset-water/detail/notes",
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
