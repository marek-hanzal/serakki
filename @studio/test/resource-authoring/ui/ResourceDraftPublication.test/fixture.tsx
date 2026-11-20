import { IdKeySchema } from "~/game-value/schema/IdKeySchema";
import { StudioTestUids } from "~test/project-authoring/support/studioTestPayload";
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
import { match } from "ts-pattern";

import { RendererAtomRegistry } from "~/application-runtime/atom/RendererAtomRegistry";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { StudioProjectAtom } from "~studio/authoring-session/atom/StudioProjectAtom";
import { StudioUnsavedChanges } from "~studio/authoring-session/service/StudioUnsavedChanges";
import { StudioShell } from "~studio/authoring-shell/ui/StudioShell";
import { StudioHostNavigationProvider } from "~studio/authoring-shell/ui/StudioHostNavigationProvider";
import { StudioProjectProvider } from "~studio/authoring-session/ui/StudioProjectProvider";
import { StudioAudioResourceDetail } from "~studio/audio-authoring/ui/StudioAudioResourceDetail";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { serializeProjectFn } from "~studio/project-authoring/fn/serializeProjectFn";

import { StudioVisualEdit } from "~studio/resource-authoring/ui/StudioVisualEdit";
import {
	studioTestConfig,
	studioTestResources,
} from "~test/project-authoring/support/studioTestPayload";
import { StudioEntryProvider } from "~studio/studio-entry/ui/StudioEntryProvider";

export const mountResourceFn = async (type: "artwork" | "image" | "music" | "sfx") => {
	const resourceUid = match(type)
		.with("artwork", () => StudioTestUids.waterArtwork)
		.with("image", () => StudioTestUids.hero)
		.otherwise(() => Uids.recording);
	let current: ProjectPayloadSchema.Type = {
		projectId: `resource-publication-${type}`,
		title: studioTestConfig.meta.title,
		version: {
			major: 1,
			minor: 0,
		},
		createdAtMs: 1,
		updatedAtMs: 1,
		revision: 1,
		config: prepareGameConfigFn(studioTestConfig),
		resources:
			type === "music" || type === "sfx"
				? [
						...studioTestResources,
						{
							uid: resourceUid,
							type,
							title: "Recording",
							size: 10,
							version: "1",
						},
					]
				: studioTestResources,
	};
	let changedFn: ((projectId: string) => void) | undefined;
	const writeFn = vi.fn(
		async (request: {
			expectedRevision: number;
			title?: string;
			resource?: {
				uid: number;
				title: string;
			};
		}) => {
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
								title: request.title ?? request.resource?.title ?? resource.title,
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
			replaceResourceFn: writeFn,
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
	const collection = type === "image" ? "images" : type;
	const edit = createRoute({
		getParentRoute: () => studio,
		path: `${collection}/$resourceUid/edit`,
		params: {
			parse: ({ resourceUid, ...rest }) => ({
				...rest,
				resourceUid: IdKeySchema.parse(resourceUid),
			}),
			stringify: ({ resourceUid, ...rest }) => ({
				...rest,
				resourceUid: String(resourceUid),
			}),
		},
		component: () =>
			type === "music" || type === "sfx" ? (
				<StudioAudioResourceDetail
					resourceUid={resourceUid}
					type={type}
					section="edit"
				/>
			) : (
				<StudioVisualEdit
					resourceUid={resourceUid}
					type={type}
					filter="all"
					query=""
				/>
			),
	});
	const list = createRoute({
		getParentRoute: () => studio,
		path: collection,
		component: () => <p>Collection</p>,
	});
	const router = createRouter({
		routeTree: rootRoute.addChildren([
			rootRouteApp.addChildren([
				studio.addChildren([
					edit,
					list,
					createRoute({
						getParentRoute: () => studio,
						path: `${collection}/$resourceUid/detail/overview`,
						params: {
							parse: ({ resourceUid, ...rest }) => ({
								...rest,
								resourceUid: IdKeySchema.parse(resourceUid),
							}),
							stringify: ({ resourceUid, ...rest }) => ({
								...rest,
								resourceUid: String(resourceUid),
							}),
						},
						component: () => null,
					}),
					createRoute({
						getParentRoute: () => studio,
						path: `${collection}/$resourceUid/view`,
						params: {
							parse: ({ resourceUid, ...rest }) => ({
								...rest,
								resourceUid: IdKeySchema.parse(resourceUid),
							}),
							stringify: ({ resourceUid, ...rest }) => ({
								...rest,
								resourceUid: String(resourceUid),
							}),
						},
						component: () => null,
					}),
				]),
			]),
		]),
		history: createMemoryHistory({
			initialEntries: [
				`/studio/${loaded.projectId}/${collection}/${resourceUid}/edit`,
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
					<StudioHostNavigationProvider
						value={{
							leaveFn: async () => undefined,
						}}
					>
						<StudioEntryProvider value="/studio/$projectId">
							<RouterProvider router={router} />
						</StudioEntryProvider>
					</StudioHostNavigationProvider>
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
		collectionPath: `/studio/${loaded.projectId}/${collection}`,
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
