import { IdKeySchema } from "~/game-value/schema/IdKeySchema";
import type { ProjectPayloadSchema } from "~studio/project-authoring/schema/ProjectPayloadSchema";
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

import { createStudioProjectIdItemsItemUidDetailViewFn } from "~studio/studio-entry/ui/createStudioProjectIdItemsItemUidDetailViewFn";
import { createStudioProjectIdItemsItemUidDetailSectionIdViewFn } from "~studio/studio-entry/ui/createStudioProjectIdItemsItemUidDetailSectionIdViewFn";
import { createStudioProjectIdArtworkResourceUidDetailViewFn } from "~studio/studio-entry/ui/createStudioProjectIdArtworkResourceUidDetailViewFn";
import { createStudioProjectIdArtworkResourceUidDetailNotesViewFn } from "~studio/studio-entry/ui/createStudioProjectIdArtworkResourceUidDetailNotesViewFn";
import { createStudioProjectIdImagesResourceUidDetailViewFn } from "~studio/studio-entry/ui/createStudioProjectIdImagesResourceUidDetailViewFn";
import { createStudioProjectIdImagesResourceUidDetailNotesViewFn } from "~studio/studio-entry/ui/createStudioProjectIdImagesResourceUidDetailNotesViewFn";
import { RendererAtomRegistry } from "~/application-runtime/atom/RendererAtomRegistry";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { StudioProjectAtom } from "~studio/authoring-session/atom/StudioProjectAtom";
import { StudioProjectReplacementEpochAtom } from "~studio/authoring-session/atom/StudioProjectReplacementEpochAtom";
import { StudioUnsavedChanges } from "~studio/authoring-session/service/StudioUnsavedChanges";
import { StudioProjectProvider } from "~studio/authoring-session/ui/StudioProjectProvider";
import { StudioProjectReplacementBoundary } from "~studio/authoring-session/ui/StudioProjectReplacementBoundary";
import { StudioShell } from "~studio/authoring-shell/ui/StudioShell";
import { StudioHostNavigationProvider } from "~studio/authoring-shell/ui/StudioHostNavigationProvider";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { serializeProjectFn } from "~studio/project-authoring/fn/serializeProjectFn";

import {
	studioNotesTestProject,
	studioNotesTestState as state,
} from "~test/project-note/support/StudioNotesFixture";
import { studioTestConfig } from "~test/project-authoring/support/studioTestPayload";
import { StudioEntryProvider } from "~studio/studio-entry/ui/StudioEntryProvider";

const ItemDetailRoute = createStudioProjectIdItemsItemUidDetailViewFn(
	"/_app/studio/$projectId/items/$itemUid/detail",
);
const ItemNotesRoute = createStudioProjectIdItemsItemUidDetailSectionIdViewFn(
	"/_app/studio/$projectId/items/$itemUid/detail/$sectionId",
);
const ArtworkDetailRoute = createStudioProjectIdArtworkResourceUidDetailViewFn(
	"/_app/studio/$projectId/artwork/$resourceUid/detail",
);
const ArtworkNotesRoute = createStudioProjectIdArtworkResourceUidDetailNotesViewFn(
	"/_app/studio/$projectId/artwork/$resourceUid/detail/notes",
);
const ImageDetailRoute = createStudioProjectIdImagesResourceUidDetailViewFn(
	"/_app/studio/$projectId/images/$resourceUid/detail",
);
const ImageNotesRoute = createStudioProjectIdImagesResourceUidDetailNotesViewFn(
	"/_app/studio/$projectId/images/$resourceUid/detail/notes",
);

export const mountNotesFn = async (scope: "item" | "artwork" | "image") => {
	const resourceUid = scope === "image" ? 404 : 402;
	let current: ProjectPayloadSchema.Type = {
		...studioNotesTestProject,
		title: studioTestConfig.meta.title,
		resources: [
			...studioNotesTestProject.resources,
			{
				uid: 404,
				title: "Image",
				type: "image",
				size: 0,
				version: "1",
			},
		],
	};
	state.notes = [
		{
			noteId: 20001,
			projectId: current.projectId,
			content: "Existing note",
			itemUids: [
				101,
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
	vi.stubGlobal("serakkiStudio", {
		studio: {
			readProjectFn: async () => ({
				type: "success",
				value: serializeProjectFn(current),
			}),
			onProjectChangedFn: (listenerFn: (projectId: string) => void) => {
				listeners.add(listenerFn);
				return () => listeners.delete(listenerFn);
			},
		},
		studioMcp: {
			setProjectContextFn: async () => undefined,
			clearProjectContextFn: async () => undefined,
		},
	});
	vi.stubGlobal("scrollTo", vi.fn());
	const owner = await RendererRuntime.runPromise(StudioUnsavedChanges);
	owner.discardAllFn();
	const projectAtom = StudioProjectAtom(current.projectId);
	const epochAtom = StudioProjectReplacementEpochAtom(current.projectId);
	const releaseProjectFn = RendererAtomRegistry.mount(projectAtom);
	const releaseEpochFn = RendererAtomRegistry.mount(epochAtom);
	RendererAtomRegistry.set(projectAtom, {
		replacement: current,
	});
	RendererAtomRegistry.set(epochAtom, 0);
	const loaded = current;
	const Shell = () => {
		return (
			<StudioProjectProvider loaded={loaded}>
				<StudioProjectReplacementBoundary>
					<StudioHostNavigationProvider
						value={{
							leaveFn: async () => undefined,
						}}
					>
						<StudioShell>
							<Outlet />
						</StudioShell>
					</StudioHostNavigationProvider>
				</StudioProjectReplacementBoundary>
			</StudioProjectProvider>
		);
	};
	const rootRoute = createRootRoute();
	const rootRouteApp = createRoute({
		getParentRoute: () => rootRoute,
		id: "_app",
	});
	const studio = createRoute({
		getParentRoute: () => rootRouteApp,
		path: "/studio/$projectId",
		component: Shell,
	});
	const itemDetail = createRoute({
		getParentRoute: () => studio,
		path: "items/$itemUid/detail",
		params: {
			parse: (params) => ({
				...params,
				itemUid: IdKeySchema.parse(params.itemUid),
			}),
			stringify: (params) => ({
				...params,
				itemUid: String(params.itemUid),
			}),
		},
		component: ItemDetailRoute.component,
	});
	const itemNotes = createRoute({
		getParentRoute: () => itemDetail,
		path: "$sectionId",
		component: ItemNotesRoute.component,
	});
	const artwork = createRoute({
		getParentRoute: () => studio,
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
		params: {
			parse: (params) => ({
				...params,
				resourceUid: IdKeySchema.parse(params.resourceUid),
			}),
			stringify: (params) => ({
				...params,
				resourceUid: String(params.resourceUid),
			}),
		},
		component: ArtworkDetailRoute.component,
	});
	const artworkNotes = createRoute({
		getParentRoute: () => artworkDetail,
		path: "notes",
		component: ArtworkNotesRoute.component,
	});
	const images = createRoute({
		getParentRoute: () => studio,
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
		params: {
			parse: (params) => ({
				...params,
				resourceUid: IdKeySchema.parse(params.resourceUid),
			}),
			stringify: (params) => ({
				...params,
				resourceUid: String(params.resourceUid),
			}),
		},
		component: ImageDetailRoute.component,
	});
	const imageNotes = createRoute({
		getParentRoute: () => imageDetail,
		path: "notes",
		component: ImageNotesRoute.component,
	});
	const other = createRoute({
		getParentRoute: () => studio,
		path: "items/list",
		component: () => <p>Other workspace</p>,
	});
	const path =
		scope === "item"
			? `/studio/${current.projectId}/items/101/detail/notes`
			: `/studio/${current.projectId}/${scope === "image" ? "images" : "artwork"}/${resourceUid}/detail/notes`;
	const router = createRouter({
		routeTree: rootRoute.addChildren([
			rootRouteApp.addChildren([
				studio.addChildren([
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
				<StudioEntryProvider value="/studio/$projectId">
					<RouterProvider router={router} />
				</StudioEntryProvider>
			</RegistryContext.Provider>,
		),
	);
	await vi.waitFor(() => expect(host.querySelector('[data-ui="StudioNote"]')).not.toBeNull());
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
								...studioTestConfig,
								items: {},
								spaces: (studioTestConfig.spaces ?? []).map((template) => ({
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
