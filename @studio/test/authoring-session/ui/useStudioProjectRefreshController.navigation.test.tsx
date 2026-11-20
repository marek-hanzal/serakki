import { IdKeySchema } from "~/game-value/schema/IdKeySchema";
import { IdSchema } from "~/game-value/schema/IdSchema";
// @vitest-environment jsdom
import type { ProjectPayloadSchema } from "~studio/project-authoring/schema/ProjectPayloadSchema";

import { Effect } from "effect";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { TestRendererLayer } from "~test/support/layer/TestRendererLayer";

beforeAll(() => {
	Effect.runSync(RendererRuntime.installFx(TestRendererLayer));
	RendererRuntime.runSync(Effect.void);
});
afterAll(() => RendererRuntime.dispose());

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
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { z } from "zod";

import { RendererAtomRegistry } from "~/application-runtime/atom/RendererAtomRegistry";
import { StudioProjectAtom } from "~studio/authoring-session/atom/StudioProjectAtom";
import { useStudioProjectRefreshController } from "~studio/authoring-session/ui/useStudioProjectRefreshController";
import { useStudioNavigationBlocker } from "~studio/authoring-shell/ui/useStudioNavigationBlocker";
import { StudioEntryProvider } from "~studio/studio-entry/ui/StudioEntryProvider";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { serializeProjectFn } from "~studio/project-authoring/fn/serializeProjectFn";

import {
	studioTestConfig,
	studioTestResources,
} from "~test/project-authoring/support/studioTestPayload";
const Uids = {
	itemWaterNVoda: 6021,
	artworkWaterBlue: 6022,
};

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);

it.each([
	"/studio/$projectId",
] as const)("retains refreshed Studio navigation in %s", async (entry) => {
	const project: ProjectPayloadSchema.Type = {
		projectId: "project:old/žluťoučký svět",
		title: studioTestConfig.meta.title,
		version: {
			major: 1,
			minor: 0,
		},
		createdAtMs: 1,
		updatedAtMs: 1,
		revision: 1,
		config: prepareGameConfigFn(studioTestConfig),
		resources: studioTestResources,
	};
	const fresh = {
		...project,
		projectId: "project:new/nový svět",
		revision: 2,
	};
	const projectAtom = StudioProjectAtom(project.projectId);
	const releaseFn = RendererAtomRegistry.mount(projectAtom);
	RendererAtomRegistry.set(projectAtom, {
		replacement: project,
	});
	const refreshFn = vi.fn(async () => ({
		type: "success",
		value: serializeProjectFn(fresh),
	}));
	vi.stubGlobal("serakkiStudio", {
		studio: {
			awaitIdleFn: async () => ({
				type: "success",
				value: undefined,
			}),
			refreshProjectFn: refreshFn,
		},
	});
	const rootRoute = createRootRoute();
	const appRoute = createRoute({
		getParentRoute: () => rootRoute,
		id: "_app",
	});
	const studioRoute = createRoute({
		getParentRoute: () => appRoute,
		path: entry,
		component: () => {
			const { projectId } = studioRoute.useParams();
			const refresh = useStudioProjectRefreshController({
				projectId,
				blocked: false,
			});
			useStudioNavigationBlocker();
			return (
				<>
					<button onClick={refresh.refreshFn}>Refresh</button>
					<Outlet />
				</>
			);
		},
	});
	const leafRoute = createRoute({
		getParentRoute: () => studioRoute,
		path: "items/$itemUid/form/$sectionId",
		params: {
			parse: ({ itemUid, sectionId }) => ({
				itemUid: IdKeySchema.parse(itemUid),
				sectionId,
			}),
			stringify: ({ itemUid, sectionId }) => ({
				itemUid: String(itemUid),
				sectionId,
			}),
		},
		validateSearch: z.object({
			resourceUid: IdSchema.optional(),
			interactions: z.number().optional(),
		}),
		component: () => <span>{leafRoute.useParams().itemUid}</span>,
	});
	const router = createRouter({
		routeTree: rootRoute.addChildren([
			appRoute.addChildren([
				studioRoute.addChildren([
					leafRoute,
				]),
			]),
		]),
		history: createMemoryHistory(),
	});
	const params = {
		projectId: project.projectId,
		itemUid: Uids.itemWaterNVoda,
		sectionId: "artwork",
	};
	const search = {
		resourceUid: Uids.artworkWaterBlue,
		interactions: 2,
	};
	await router.navigate({
		to: leafRoute.fullPath,
		params,
		search,
		hash: "preview:blue",
	});
	const initialHash = router.state.location.hash;
	const initialHistoryLength = router.history.length;
	const host = document.createElement("div");
	document.body.append(host);
	const root = createRoot(host);
	try {
		await act(async () => {
			root.render(
				<RegistryContext.Provider value={RendererAtomRegistry}>
					<StudioEntryProvider value={entry}>
						<RouterProvider router={router} />
					</StudioEntryProvider>
				</RegistryContext.Provider>,
			);
		});
		const button = host.querySelector("button");
		if (button === null) throw new Error("Missing project refresh action.");
		await act(async () => {
			button.click();
			await vi.waitFor(() => {
				expect(router.state.matches.at(-1)?.params).toEqual({
					...params,
					projectId: fresh.projectId,
				});
			});
		});
		expect(refreshFn).toHaveBeenCalledExactlyOnceWith({
			projectId: project.projectId,
			allowProjectIdChange: true,
		});
		expect(router.state.matches.at(-1)?.routeId).toBe(leafRoute.id);
		expect(router.state.location.search).toEqual(search);
		expect(router.state.location.hash).toBe(initialHash);
		expect(router.history.length).toBe(initialHistoryLength);
		expect(host.textContent).toContain(String(params.itemUid));
	} finally {
		await act(async () => root.unmount());
		releaseFn();
		host.remove();
		vi.unstubAllGlobals();
	}
});
