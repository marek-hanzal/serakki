import { StudioTestUids } from "~test/project-authoring/support/studioTestPayload";
// @vitest-environment jsdom
import { useTestStudioProjectSearch } from "~test/authoring-session/support/useTestStudioProjectSearch";
import { TestRendererLayer } from "~test/support/layer/TestRendererLayer";
import { serializeProjectFn } from "~studio/project-authoring/fn/serializeProjectFn";
import { serializeGameConfigFn } from "~/game-config/fn/serializeGameConfigFn";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { RegistryContext, useAtomValue } from "@effect/atom-react";
import {
	createMemoryHistory,
	createRootRoute,
	createRoute,
	createRouter,
	Outlet,
	RouterProvider,
} from "@tanstack/react-router";
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { Effect } from "effect";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { RendererAtomRegistry } from "~/application-runtime/atom/RendererAtomRegistry";
import { StudioProjectAtom } from "~studio/authoring-session/atom/StudioProjectAtom";
import { StudioProjectReplacementBoundary } from "~studio/authoring-session/ui/StudioProjectReplacementBoundary";
import { StudioProjectReplacementEpochAtom } from "~studio/authoring-session/atom/StudioProjectReplacementEpochAtom";
import { StudioShell } from "~studio/authoring-shell/ui/StudioShell";
import { StudioHostNavigationProvider } from "~studio/authoring-shell/ui/StudioHostNavigationProvider";
import { useStudioVisualEditController } from "~studio/resource-authoring/ui/useStudioVisualEditController";

import {
	studioTestPayload,
	studioTestResources,
} from "~test/project-authoring/support/studioTestPayload";
import { StudioEntryProvider } from "~studio/studio-entry/ui/StudioEntryProvider";

vi.mock("~studio/authoring-session/ui/useStudioProject", () => ({
	useStudioProject: () => useAtomValue(StudioProjectAtom("artwork-refresh-session")),
}));
vi.mock("~studio/authoring-session/ui/useStudioProjectSearch", () => ({
	useStudioProjectSearch: () =>
		useTestStudioProjectSearch(useAtomValue(StudioProjectAtom("artwork-refresh-session"))),
}));
vi.mock("~studio/authoring-session/ui/useResourceUrl", () => ({
	useResourceUrl: () => undefined,
}));
vi.mock("~studio/authoring-form/ui/StudioItemThumbnail", () => ({
	StudioItemThumbnail: () => null,
}));
Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);
it("drains admitted artwork commit and publication before hard Refresh", async () => {
	const project = {
		projectId: "artwork-refresh-session",
		title: studioTestPayload.config.meta.title,
		version: {
			major: 1,
			minor: 0,
		},
		createdAtMs: 1,
		updatedAtMs: 1,
		revision: 0,
		config: prepareGameConfigFn(studioTestPayload.config),
		resources: studioTestResources,
	};
	const fresh = {
		...project,
		title: "Externally refreshed title",
		config: prepareGameConfigFn({
			...serializeGameConfigFn(project.config),
			meta: {
				...project.config.meta,
				title: "Externally refreshed title",
			},
		}),
	};
	const atom = StudioProjectAtom(project.projectId);
	const releaseFn = RendererAtomRegistry.mount(atom);
	RendererAtomRegistry.set(atom, {
		replacement: project,
	});
	let finishReplaceFn!: () => void;
	const replacementPending = new Promise<void>((resolveFn) => {
		finishReplaceFn = resolveFn;
	});
	const replaceResourceFn = vi.fn(async ({ resourceUid, resource }) => {
		await replacementPending;
		return {
			type: "success",
			value: {
				...serializeProjectFn(project),
				revision: 1,
				updatedAtMs: 2,
				resources: project.resources.map((r) =>
					r.uid === resourceUid
						? {
								...r,
								uid: resource.uid,
								title: resource.title,
							}
						: r,
				),
			},
		};
	});
	vi.stubGlobal("serakkiStudio", {
		file: {
			readPathFn: () => "/tmp/replacement.png",
		},
		studio: {
			awaitIdleFn: async () => ({
				type: "success",
				value: undefined,
			}),
			refreshProjectFn: async () => ({
				type: "success",
				value: serializeProjectFn(fresh),
			}),
			readProjectFn: async () => ({
				type: "success",
				value: serializeProjectFn(project),
			}),
			replaceResourceFn,
		},
		lifecycle: {
			readSimulationPauseFn: async () => ({
				revision: 0,
				paused: false,
			}),
			onSimulationPauseFn: () => () => undefined,
		},
	});
	vi.stubGlobal("scrollTo", vi.fn());
	let controller!: useStudioVisualEditController.Output;
	const Probe = () => {
		controller = useStudioVisualEditController({
			type: "artwork",
			resourceUid: StudioTestUids.waterArtwork,
			filter: "all",
			query: "",
		});
		return createElement("div", null, "artwork form");
	};
	const rootRoute = createRootRoute();
	const rootRouteApp = createRoute({
		getParentRoute: () => rootRoute,
		id: "_app",
	});
	const studio = createRoute({
		getParentRoute: () => rootRouteApp,
		path: "/studio/$projectId",
		component: () =>
			createElement(
				StudioProjectReplacementBoundary,
				null,
				createElement(StudioShell, null, createElement(Outlet)),
			),
	});
	const edit = createRoute({
		getParentRoute: () => studio,
		path: "artwork/item-water/edit",
		component: Probe,
	});
	const overview = createRoute({
		getParentRoute: () => studio,
		path: "artwork/$resourceUid/detail/overview",
		component: () => createElement("div", null, "overview"),
	});
	const router = createRouter({
		routeTree: rootRoute.addChildren([
			rootRouteApp.addChildren([
				studio.addChildren([
					edit,
					overview,
				]),
			]),
		]),
		history: createMemoryHistory({
			initialEntries: [
				"/studio/artwork-refresh-session/artwork/item-water/edit",
			],
		}),
		defaultPendingMs: 60000,
	});
	// Match renderer bootstrap: process owners exist before Studio presentation mounts.
	await RendererRuntime.runPromise(Effect.void);
	await router.load();
	const host = document.createElement("div");
	document.body.append(host);
	const root = createRoot(host);
	try {
		await act(async () =>
			root.render(
				createElement(
					RegistryContext.Provider,
					{
						value: RendererAtomRegistry,
					},
					createElement(
						StudioHostNavigationProvider,
						{
							value: {
								leaveFn: async () => {
									throw new Error("Unexpected host exit.");
								},
							},
						},
						createElement(
							StudioEntryProvider,
							{
								value: "/studio/$projectId",
							},
							createElement(RouterProvider, {
								router,
							}),
						),
					),
				),
			),
		);
		await act(async () =>
			controller.setFileFn(
				new File(
					[
						"png",
					],
					"replacement.png",
					{
						type: "image/png",
					},
				),
			),
		);
		let completed: boolean | undefined;
		await act(async () => {
			void controller.saveFn().then((value) => {
				completed = value;
			});
		});
		await vi.waitFor(() => expect(replaceResourceFn).toHaveBeenCalledTimes(1));
		const refreshButton = host.querySelector<HTMLButtonElement>(
			"[data-ui=StudioProjectRefresh]",
		);
		expect(refreshButton).not.toBeNull();
		await act(async () => refreshButton!.click());
		expect(RendererAtomRegistry.get(StudioProjectReplacementEpochAtom(project.projectId))).toBe(
			0,
		);
		expect(completed).toBeUndefined();
		await act(async () => {
			finishReplaceFn();
			await vi.waitFor(() =>
				expect(
					RendererAtomRegistry.get(StudioProjectReplacementEpochAtom(project.projectId)),
				).toBe(1),
			);
		});
		expect(replaceResourceFn).toHaveBeenCalledTimes(1);
		await vi.waitFor(() => expect(completed).not.toBeUndefined());
		expect(controller.file).toBeUndefined();
		expect(RendererAtomRegistry.get(atom)?.config.meta.title).toBe(
			"Externally refreshed title",
		);
	} finally {
		await act(async () => root.unmount());
		releaseFn();
		host.remove();
		vi.unstubAllGlobals();
	}
});

beforeAll(() => Effect.runSync(RendererRuntime.installFx(TestRendererLayer)));
afterAll(() => RendererRuntime.dispose());
