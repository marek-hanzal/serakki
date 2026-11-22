// long-file: 311 lines; one routed resource-edit harness: its Studio bridge with both title writes, unsaved-changes owner, Music section and Artwork Edit route trees, peer publication and error-boundary capture serve one lifecycle suite.
import { Route as AudioSectionRoute } from "~studio/@routes/_app/studio/$projectId/audio/$audioType/$resourceUid/$sectionId";
import { Route as AudioTypeRoute } from "~studio/@routes/_app/studio/$projectId/audio/$audioType";
import { Route as ArtworkResourceRoute } from "~studio/@routes/_app/studio/$projectId/artwork/$resourceUid";
import type { ProjectPayloadSchema } from "~studio/project-authoring/schema/ProjectPayloadSchema";
import type { ProjectRepository } from "~studio/project-authoring/service/ProjectRepository";
import { TestRendererLayer } from "~test/support/layer/TestRendererLayer";
import { Effect } from "effect";
import { RegistryContext } from "@effect/atom-react";
import { HotkeysProvider } from "@tanstack/react-hotkeys";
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

import { RendererAtomRegistry } from "~/renderer/atom/RendererAtomRegistry";
import { RendererRuntime } from "~/renderer/service/RendererRuntime";
import { StudioProjectAtom } from "~studio/authoring-session/atom/StudioProjectAtom";
import { StudioUnsavedChanges } from "~studio/authoring-session/service/StudioUnsavedChanges";
import { StudioShell } from "~studio/authoring-shell/ui/StudioShell";
import { StudioHostNavigationContext } from "~studio/authoring-shell/ui/StudioHostNavigationContext";
import { StudioProjectProvider } from "~studio/authoring-session/ui/StudioProjectProvider";
import { StudioAudioResourceDetail } from "~studio/audio-authoring/ui/StudioAudioResourceDetail";
import { StudioVisualEdit } from "~studio/resource-authoring/ui/StudioVisualEdit";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { serializeProjectFn } from "~studio/project-authoring/fn/serializeProjectFn";

import {
	StudioTestUids,
	studioTestConfig,
	studioTestResources,
} from "~test/project-authoring/support/studioTestPayload";

export const Uids = {
	recording: 8002,
	otherArtwork: 6013,
};

/**
 * Mounts one routed resource edit whose project publications arrive through the Studio bridge:
 * a Music section (Edit by default) or the water Artwork Edit, which follows its route param in place.
 */
export const mountResourceFn = async ({
	type = "music",
	section = "edit",
	editLoaderFn,
}: {
	readonly type?: "music" | "artwork";
	readonly section?: "view" | "edit";
	/** Holds a navigation to Music Edit pending while the departing section stays mounted. */
	readonly editLoaderFn?: () => Promise<void>;
} = {}) => {
	const resourceUid = type === "music" ? Uids.recording : StudioTestUids.waterArtwork;
	let current: ProjectPayloadSchema.Type = {
		projectId: "resource-edit",
		title: studioTestConfig.meta.title,
		version: {
			major: 1,
			minor: 0,
		},
		createdAtMs: 1,
		updatedAtMs: 1,
		revision: 1,
		config: prepareGameConfigFn(studioTestConfig),
		resources: [
			...studioTestResources,
			{
				uid: Uids.recording,
				type: "music",
				title: "Recording",
				size: 10,
				version: "1",
			},
			{
				uid: Uids.otherArtwork,
				type: "artwork",
				title: "Other artwork",
				size: 1,
				version: "1",
			},
		],
	};
	let changedFn: ((projectId: string) => void) | undefined;
	/** Both title writes, metadata-only Audio and Artwork replacement, settle through this one revision check. */
	const writeFn = vi.fn(
		async (request: { expectedRevision: number; resourceUid: number; title: string }) => {
			if (request.expectedRevision !== current.revision)
				return {
					type: "failure",
					error: {
						operation: "save-resource-metadata",
						reason: "revision-conflict",
						message: "Changed.",
					},
				};
			current = {
				...current,
				revision: current.revision + 1,
				updatedAtMs: current.updatedAtMs + 1,
				resources: current.resources.map((resource) =>
					resource.uid === request.resourceUid
						? {
								...resource,
								title: request.title,
							}
						: resource,
				),
			};
			return {
				type: "success",
				value: serializeProjectFn(current),
			};
		},
	);
	vi.stubGlobal("serakkiStudio", {
		studio: {
			readProjectFn: async () => ({
				type: "success",
				value: serializeProjectFn(current),
			}),
			saveResourceMetadataFn: writeFn,
			replaceResourceFn: (request: ProjectRepository.ReplaceResourceProps) =>
				writeFn({
					expectedRevision: request.expectedRevision,
					resourceUid: request.resourceUid,
					title: request.resource.title,
				}),
			onProjectChangedFn: (listenerFn: (projectId: string) => void) => {
				changedFn = listenerFn;
				return () => {
					changedFn = undefined;
				};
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
	const atom = StudioProjectAtom(current.projectId);
	const releaseFn = RendererAtomRegistry.mount(atom);
	RendererAtomRegistry.set(atom, {
		replacement: current,
	});
	const loaded = current;
	const rootRoute = createRootRoute();
	const rootRouteApp = createRoute({
		getParentRoute: () => rootRoute,
		id: "_app",
	});
	const studio = createRoute({
		getParentRoute: () => rootRouteApp,
		path: "/studio/$projectId",
		component: () => (
			<StudioProjectProvider loaded={loaded}>
				<StudioShell>
					<Outlet />
				</StudioShell>
			</StudioProjectProvider>
		),
	});
	const audio = createRoute({
		getParentRoute: () => studio,
		path: "/audio/$audioType",
		params: AudioTypeRoute.options.params,
	});
	const detail = createRoute({
		getParentRoute: () => audio,
		path: "/$resourceUid/$sectionId",
		params: AudioSectionRoute.options.params,
		loader: ({ params }) => (params.sectionId === "edit" ? editLoaderFn?.() : undefined),
		component: () => {
			const { sectionId } = detail.useParams();
			return (
				<StudioAudioResourceDetail
					key={sectionId}
					resourceUid={Uids.recording}
					type="music"
					section={sectionId === "edit" ? "edit" : "view"}
				/>
			);
		},
	});
	const list = createRoute({
		getParentRoute: () => audio,
		path: "/",
		component: () => <p>Collection</p>,
	});
	const artworkLibrary = createRoute({
		getParentRoute: () => studio,
		path: "/artwork",
	});
	const artwork = createRoute({
		getParentRoute: () => artworkLibrary,
		path: "/$resourceUid",
		params: ArtworkResourceRoute.options.params,
	});
	const artworkEdit = createRoute({
		getParentRoute: () => artwork,
		path: "/edit",
		component: () => (
			<StudioVisualEdit
				filter="all"
				query=""
				resourceUid={artwork.useParams().resourceUid}
				type="artwork"
			/>
		),
	});
	const router = createRouter({
		routeTree: rootRoute.addChildren([
			rootRouteApp.addChildren([
				studio.addChildren([
					audio.addChildren([
						detail,
						list,
					]),
					artworkLibrary.addChildren([
						artwork.addChildren([
							artworkEdit,
						]),
					]),
				]),
			]),
		]),
		history: createMemoryHistory({
			initialEntries: [
				type === "music"
					? `/studio/${loaded.projectId}/audio/music/${resourceUid}/${section}`
					: `/studio/${loaded.projectId}/artwork/${resourceUid}/edit`,
			],
		}),
		defaultPendingMs: 60_000,
	});
	await router.load();
	const host = document.createElement("div");
	document.body.append(host);
	/** Receives what an error boundary caught from the mounted surface. */
	const caughtFn = vi.fn();
	const root = createRoot(host, {
		onCaughtError: caughtFn,
	});
	await act(async () =>
		root.render(
			<RegistryContext.Provider value={RendererAtomRegistry}>
				<HotkeysProvider>
					<StudioHostNavigationContext
						value={{
							leaveFn: async () => undefined,
						}}
					>
						<RouterProvider router={router} />
					</StudioHostNavigationContext>
				</HotkeysProvider>
			</RegistryContext.Provider>,
		),
	);
	return {
		host,
		owner,
		router,
		writeFn,
		caughtFn,
		unmountFn: () => act(async () => root.unmount()),
		/** Publishes a peer title of the mounted resource. */
		publishFn: async (title: string) => {
			current = {
				...current,
				revision: current.revision + 1,
				updatedAtMs: current.updatedAtMs + 1,
				resources: current.resources.map((resource) =>
					resource.uid === resourceUid
						? {
								...resource,
								title,
							}
						: resource,
				),
			};
			await act(async () => {
				if (changedFn === undefined) throw new Error("Missing project subscription.");
				changedFn(current.projectId);
				await vi.waitFor(() =>
					expect(RendererAtomRegistry.get(atom)?.revision).toBe(current.revision),
				);
			});
		},
		cleanupFn: async () => {
			await act(async () => {
				owner.discardAllFn();
				root.unmount();
			});
			releaseFn();
			host.remove();
			vi.unstubAllGlobals();
		},
	};
};

beforeAll(() => Effect.runSync(RendererRuntime.installFx(TestRendererLayer)));
afterAll(() => RendererRuntime.dispose());
