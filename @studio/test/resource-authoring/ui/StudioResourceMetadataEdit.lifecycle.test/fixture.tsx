// long-file: 255 lines; one routed Music section harness: its Studio bridge, unsaved-changes owner, audio route tree and peer publication helper serve one lifecycle suite.
import { Route as AudioSectionRoute } from "~studio/@routes/_app/studio/$projectId/audio/$audioType/$resourceUid/$sectionId";
import { Route as AudioTypeRoute } from "~studio/@routes/_app/studio/$projectId/audio/$audioType";
import type { ProjectPayloadSchema } from "~studio/project-authoring/schema/ProjectPayloadSchema";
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

import { RendererAtomRegistry } from "~/application-runtime/atom/RendererAtomRegistry";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { StudioProjectAtom } from "~studio/authoring-session/atom/StudioProjectAtom";
import { StudioUnsavedChanges } from "~studio/authoring-session/service/StudioUnsavedChanges";
import { StudioShell } from "~studio/authoring-shell/ui/StudioShell";
import { StudioHostNavigationContext } from "~studio/authoring-shell/ui/StudioHostNavigationContext";
import { StudioProjectProvider } from "~studio/authoring-session/ui/StudioProjectProvider";
import { StudioAudioResourceDetail } from "~studio/audio-authoring/ui/StudioAudioResourceDetail";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { serializeProjectFn } from "~studio/project-authoring/fn/serializeProjectFn";

import {
	studioTestConfig,
	studioTestResources,
} from "~test/project-authoring/support/studioTestPayload";

/** Mounts one routed Music section, Edit by default, whose project publications arrive through the Studio bridge. */
export const mountResourceFn = async ({
	section = "edit",
	editLoaderFn,
}: {
	readonly section?: "view" | "edit";
	/** Holds a navigation to Edit pending while the departing section stays mounted. */
	readonly editLoaderFn?: () => Promise<void>;
} = {}) => {
	const resourceUid = Uids.recording;
	let current: ProjectPayloadSchema.Type = {
		projectId: "resource-publication-music",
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
				uid: resourceUid,
				type: "music",
				title: "Recording",
				size: 10,
				version: "1",
			},
		],
	};
	let changedFn: ((projectId: string) => void) | undefined;
	const writeFn = vi.fn(async (request: { expectedRevision: number; title: string }) => {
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
				resource.uid === resourceUid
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
	});
	vi.stubGlobal("serakkiStudio", {
		studio: {
			readProjectFn: async () => ({
				type: "success",
				value: serializeProjectFn(current),
			}),
			saveResourceMetadataFn: writeFn,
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
					resourceUid={resourceUid}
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
	const router = createRouter({
		routeTree: rootRoute.addChildren([
			rootRouteApp.addChildren([
				studio.addChildren([
					audio.addChildren([
						detail,
						list,
					]),
				]),
			]),
		]),
		history: createMemoryHistory({
			initialEntries: [
				`/studio/${loaded.projectId}/audio/music/${resourceUid}/${section}`,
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
		unmountFn: () => act(async () => root.unmount()),
		/** Publishes a peer title, or deletes the recording when the title is omitted. */
		publishFn: async (title?: string) => {
			current = {
				...current,
				revision: current.revision + 1,
				updatedAtMs: current.updatedAtMs + 1,
				resources:
					title === undefined
						? current.resources.filter(({ uid }) => uid !== resourceUid)
						: current.resources.map((resource) =>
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

const Uids = {
	recording: 8002,
};
