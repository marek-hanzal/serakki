import type { ProjectPayloadSchema } from "~/project-authoring/schema/ProjectPayloadSchema";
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
import { EditorProjectAtom } from "~/authoring-session/atom/EditorProjectAtom";
import { EditorUnsavedChanges } from "~/authoring-session/service/EditorUnsavedChanges";
import { EditorShell } from "~/authoring-shell/ui/EditorShell";
import { EditorHostNavigationProvider } from "~/authoring-shell/ui/EditorHostNavigationProvider";
import { EditorProjectProvider } from "~/authoring-session/ui/EditorProjectProvider";
import { EditorAudioResourceDetail } from "~/audio-authoring/ui/EditorAudioResourceDetail";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { serializeProjectFn } from "~/project-authoring/fn/serializeProjectFn";

import { EditorVisualEdit } from "~/resource-authoring/ui/EditorVisualEdit";
import {
	editorTestConfig,
	editorTestResources,
} from "~test/project-authoring/support/editorTestPayload";
import { TranslationTestProvider } from "~test/support/TranslationTestProvider";

export const mountResourceFn = async (type: "artwork" | "image" | "music" | "sfx") => {
	const resourceUid = match(type)
		.with("artwork", () => "item-water")
		.with("image", () => "hero")
		.otherwise(() => "recording");
	let current: ProjectPayloadSchema.Type = {
		projectId: `resource-publication-${type}`,
		title: editorTestConfig.meta.title,
		version: {
			major: 1,
			minor: 0,
		},
		createdAtMs: 1,
		updatedAtMs: 1,
		revision: 1,
		config: prepareGameConfigFn(editorTestConfig),
		resources:
			type === "music" || type === "sfx"
				? [
						...editorTestResources,
						{
							uid: resourceUid,
							type,
							title: "Recording",
							size: 10,
							version: "1",
						},
					]
				: editorTestResources,
	};
	let changedFn: ((projectId: string) => void) | undefined;
	const writeFn = vi.fn(
		async (request: {
			expectedRevision: number;
			title?: string;
			resource?: {
				uid: string;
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
	vi.stubGlobal("serakki", {
		editor: {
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
		editorMcp: {
			setProjectContextFn: async () => undefined,
			clearProjectContextFn: async () => undefined,
		},
	});
	vi.stubGlobal("scrollTo", vi.fn());
	const owner = await RendererRuntime.runPromise(EditorUnsavedChanges);
	owner.discardAllFn();
	const atom = EditorProjectAtom(current.projectId);
	const releaseFn = RendererAtomRegistry.mount(atom);
	RendererAtomRegistry.set(atom, {
		replacement: current,
	});
	const loaded = current;
	const rootRoute = createRootRoute();
	const editor = createRoute({
		getParentRoute: () => rootRoute,
		path: "/desktop/studio/$projectId",
		component: () => (
			<EditorProjectProvider loaded={loaded}>
				<EditorShell>
					<Outlet />
				</EditorShell>
			</EditorProjectProvider>
		),
	});
	const collection = type === "image" ? "images" : type;
	const edit = createRoute({
		getParentRoute: () => editor,
		path: `${collection}/$resourceUid/edit`,
		component: () =>
			type === "music" || type === "sfx" ? (
				<EditorAudioResourceDetail
					resourceUid={resourceUid}
					type={type}
					section="edit"
				/>
			) : (
				<EditorVisualEdit
					resourceUid={resourceUid}
					type={type}
					filter="all"
					query=""
				/>
			),
	});
	const list = createRoute({
		getParentRoute: () => editor,
		path: collection,
		component: () => <p>Collection</p>,
	});
	const router = createRouter({
		routeTree: rootRoute.addChildren([
			editor.addChildren([
				edit,
				list,
				createRoute({
					getParentRoute: () => editor,
					path: `${collection}/$resourceUid/detail/overview`,
					component: () => null,
				}),
				createRoute({
					getParentRoute: () => editor,
					path: `${collection}/$resourceUid/view`,
					component: () => null,
				}),
			]),
		]),
		history: createMemoryHistory({
			initialEntries: [
				`/desktop/studio/${loaded.projectId}/${collection}/${resourceUid}/edit`,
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
					<HotkeysProvider>
						<EditorHostNavigationProvider
							value={{
								leaveFn: async () => undefined,
							}}
						>
							<RouterProvider router={router} />
						</EditorHostNavigationProvider>
					</HotkeysProvider>
				</TranslationTestProvider>
			</RegistryContext.Provider>,
		),
	);
	return {
		host,
		owner,
		router,
		writeFn,
		unmountFn: () => act(async () => root.unmount()),
		collectionPath: `/desktop/studio/${loaded.projectId}/${collection}`,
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
