import type { ProjectPayloadSchema } from "~/project-authoring/schema/ProjectPayloadSchema";
import { TestRendererLayer } from "~test/support/layer/TestRendererLayer";
import { Effect } from "effect";
import { RegistryContext } from "@effect/atom-react";
import {
	createMemoryHistory,
	createRootRoute,
	createRoute,
	createRouter,
	Outlet,
	RouterProvider,
} from "@tanstack/react-router";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterAll, beforeAll, expect, vi } from "vitest";

import { createStudioProjectIdEditorItemsItemUidDetailViewFn } from "~/editor-entry/ui/createStudioProjectIdEditorItemsItemUidDetailViewFn";
import { createStudioProjectIdEditorItemsItemUidDetailSectionIdViewFn } from "~/editor-entry/ui/createStudioProjectIdEditorItemsItemUidDetailSectionIdViewFn";
import { createStudioProjectIdArtworkResourceUidDetailViewFn } from "~/editor-entry/ui/createStudioProjectIdArtworkResourceUidDetailViewFn";
import { createStudioProjectIdArtworkResourceUidDetailNotesViewFn } from "~/editor-entry/ui/createStudioProjectIdArtworkResourceUidDetailNotesViewFn";
import { createStudioProjectIdImagesResourceUidDetailViewFn } from "~/editor-entry/ui/createStudioProjectIdImagesResourceUidDetailViewFn";
import { createStudioProjectIdImagesResourceUidDetailNotesViewFn } from "~/editor-entry/ui/createStudioProjectIdImagesResourceUidDetailNotesViewFn";
import { RendererAtomRegistry } from "~/application-runtime/atom/RendererAtomRegistry";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { EditorProjectAtom } from "~/authoring-session/atom/EditorProjectAtom";
import { EditorProjectReplacementEpochAtom } from "~/authoring-session/atom/EditorProjectReplacementEpochAtom";
import { EditorUnsavedChanges } from "~/authoring-session/service/EditorUnsavedChanges";
import { EditorProjectProvider } from "~/authoring-session/ui/EditorProjectProvider";
import { EditorProjectReplacementBoundary } from "~/authoring-session/ui/EditorProjectReplacementBoundary";
import { EditorShell } from "~/authoring-shell/ui/EditorShell";
import { EditorHostNavigationProvider } from "~/authoring-shell/ui/EditorHostNavigationProvider";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { serializeProjectFn } from "~/project-authoring/fn/serializeProjectFn";

import {
	editorNotesTestProject,
	editorNotesTestState as state,
} from "~test/project-note/support/EditorNotesFixture";
import { editorTestConfig } from "~test/project-authoring/support/editorTestPayload";
import { TranslationTestProvider } from "~test/support/TranslationTestProvider";

const ItemDetailRoute = createStudioProjectIdEditorItemsItemUidDetailViewFn(
	"/desktop/studio/$projectId/editor/items/$itemUid/detail",
);
const ItemNotesRoute = createStudioProjectIdEditorItemsItemUidDetailSectionIdViewFn(
	"/desktop/studio/$projectId/editor/items/$itemUid/detail/$sectionId",
);
const ArtworkDetailRoute = createStudioProjectIdArtworkResourceUidDetailViewFn(
	"/desktop/studio/$projectId/artwork/$resourceUid/detail",
);
const ArtworkNotesRoute = createStudioProjectIdArtworkResourceUidDetailNotesViewFn(
	"/desktop/studio/$projectId/artwork/$resourceUid/detail/notes",
);
const ImageDetailRoute = createStudioProjectIdImagesResourceUidDetailViewFn(
	"/desktop/studio/$projectId/images/$resourceUid/detail",
);
const ImageNotesRoute = createStudioProjectIdImagesResourceUidDetailNotesViewFn(
	"/desktop/studio/$projectId/images/$resourceUid/detail/notes",
);

export const mountNotesFn = async (scope: "item" | "artwork" | "image") => {
	const resourceUid = scope === "image" ? "asset-image" : "asset-water";
	let current: ProjectPayloadSchema.Type = {
		...editorNotesTestProject,
		title: editorTestConfig.meta.title,
		resources: [
			...editorNotesTestProject.resources,
			{
				uid: "asset-image",
				title: "Image",
				type: "image",
				size: 0,
				version: "1",
			},
		],
	};
	state.notes = [
		{
			noteId: "note-one",
			projectId: current.projectId,
			content: "Existing note",
			itemUids: [
				"water",
			],
			resourceUids: [
				resourceUid,
			],
			createdAtMs: 1,
			updatedAtMs: 1,
		},
	];
	state.beforeCreateFn = undefined;
	state.beforeUpdateFn = undefined;
	state.createFailures = 0;
	state.listFailures = 0;
	const listeners = new Set<(projectId: string) => void>();
	vi.stubGlobal("serakki", {
		editor: {
			readProjectFn: async () => ({
				type: "success",
				value: serializeProjectFn(current),
			}),
			onProjectChangedFn: (listenerFn: (projectId: string) => void) => {
				listeners.add(listenerFn);
				return () => listeners.delete(listenerFn);
			},
		},
		editorMcp: {
			setProjectContextFn: async () => undefined,
			clearProjectContextFn: async () => undefined,
		},
	});
	vi.stubGlobal("scrollTo", vi.fn());
	const owner = await RendererRuntime.runPromise(EditorUnsavedChanges);
	owner.discardAllFn();
	const projectAtom = EditorProjectAtom(current.projectId);
	const epochAtom = EditorProjectReplacementEpochAtom(current.projectId);
	const releaseProjectFn = RendererAtomRegistry.mount(projectAtom);
	const releaseEpochFn = RendererAtomRegistry.mount(epochAtom);
	RendererAtomRegistry.set(projectAtom, {
		replacement: current,
	});
	RendererAtomRegistry.set(epochAtom, 0);
	const loaded = current;
	const Shell = () => {
		return (
			<EditorProjectProvider loaded={loaded}>
				<EditorProjectReplacementBoundary>
					<EditorHostNavigationProvider
						value={{
							leaveFn: async () => undefined,
						}}
					>
						<EditorShell>
							<Outlet />
						</EditorShell>
					</EditorHostNavigationProvider>
				</EditorProjectReplacementBoundary>
			</EditorProjectProvider>
		);
	};
	const rootRoute = createRootRoute();
	const editor = createRoute({
		getParentRoute: () => rootRoute,
		path: "/desktop/studio/$projectId",
		component: Shell,
	});
	const itemDetail = createRoute({
		getParentRoute: () => editor,
		path: "editor/items/$itemUid/detail",
		component: ItemDetailRoute.component,
	});
	const itemNotes = createRoute({
		getParentRoute: () => itemDetail,
		path: "$sectionId",
		component: ItemNotesRoute.component,
	});
	const artwork = createRoute({
		getParentRoute: () => editor,
		path: "artwork",
		component: Outlet,
		validateSearch: () => ({
			filter: "all" as const,
			query: "",
		}),
	});
	const artworkDetail = createRoute({
		getParentRoute: () => artwork,
		path: "$resourceUid/detail",
		component: ArtworkDetailRoute.component,
	});
	const artworkNotes = createRoute({
		getParentRoute: () => artworkDetail,
		path: "notes",
		component: ArtworkNotesRoute.component,
	});
	const images = createRoute({
		getParentRoute: () => editor,
		path: "images",
		component: Outlet,
		validateSearch: () => ({
			filter: "all" as const,
			query: "",
		}),
	});
	const imageDetail = createRoute({
		getParentRoute: () => images,
		path: "$resourceUid/detail",
		component: ImageDetailRoute.component,
	});
	const imageNotes = createRoute({
		getParentRoute: () => imageDetail,
		path: "notes",
		component: ImageNotesRoute.component,
	});
	const other = createRoute({
		getParentRoute: () => editor,
		path: "editor/items/list",
		component: () => <p>Other workspace</p>,
	});
	const path =
		scope === "item"
			? `/desktop/studio/${current.projectId}/editor/items/water/detail/notes`
			: `/desktop/studio/${current.projectId}/${scope === "image" ? "images" : "artwork"}/${resourceUid}/detail/notes`;
	const router = createRouter({
		routeTree: rootRoute.addChildren([
			editor.addChildren([
				itemDetail.addChildren([
					itemNotes,
				]),
				artwork.addChildren([
					artworkDetail.addChildren([
						artworkNotes,
					]),
				]),
				images.addChildren([
					imageDetail.addChildren([
						imageNotes,
					]),
				]),
				other,
			]),
		]),
		history: createMemoryHistory({
			initialEntries: [
				path,
			],
		}),
		defaultPendingMs: 60_000,
	});
	await router.load();
	const host = document.createElement("div");
	document.body.append(host);
	const root = createRoot(host);
	await act(async () =>
		root.render(
			<RegistryContext.Provider value={RendererAtomRegistry}>
				<TranslationTestProvider>
					<RouterProvider router={router} />
				</TranslationTestProvider>
			</RegistryContext.Provider>,
		),
	);
	await vi.waitFor(() => expect(host.querySelector('[data-ui="EditorNote"]')).not.toBeNull());
	return {
		host,
		owner,
		router,
		path,
		deleteOwnerFn: async () => {
			current = {
				...current,
				revision: 2,
				updatedAtMs: 2,
				config:
					scope === "item"
						? prepareGameConfigFn({
								...editorTestConfig,
								items: {},
								templates: (editorTestConfig.templates ?? []).map((template) => ({
									...template,
									board: [],
								})),
							})
						: current.config,
				resources:
					scope === "item"
						? current.resources
						: current.resources.filter((resource) => resource.uid !== resourceUid),
			};
			state.notes = state.notes.map((note) => ({
				...note,
				updatedAtMs: 2,
				itemUids: scope === "item" ? [] : note.itemUids,
				resourceUids: scope === "item" ? note.resourceUids : [],
			}));
			await act(async () => {
				for (const listenerFn of listeners) listenerFn(current.projectId);
				await vi.waitFor(() =>
					expect(RendererAtomRegistry.get(projectAtom)?.revision).toBe(2),
				);
			});
		},
		cleanupFn: async () => {
			await act(async () => {
				owner.discardAllFn();
				root.unmount();
			});
			releaseEpochFn();
			releaseProjectFn();
			host.remove();
			vi.unstubAllGlobals();
		},
	};
};

beforeAll(() => Effect.runSync(RendererRuntime.installFx(TestRendererLayer)));
afterAll(() => RendererRuntime.dispose());
