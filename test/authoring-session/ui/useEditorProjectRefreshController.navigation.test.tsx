// @vitest-environment jsdom
import type { ProjectPayloadSchema } from "~/project-authoring/schema/ProjectPayloadSchema";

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
import { EditorProjectAtom } from "~/authoring-session/atom/EditorProjectAtom";
import { useEditorProjectRefreshController } from "~/authoring-session/ui/useEditorProjectRefreshController";
import { useEditorNavigationBlocker } from "~/authoring-shell/ui/useEditorNavigationBlocker";
import { StudioEntryProvider } from "~/editor-entry/ui/StudioEntryProvider";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { serializeProjectFn } from "~/project-authoring/fn/serializeProjectFn";

import {
	editorTestConfig,
	editorTestResources,
} from "~test/project-authoring/support/editorTestPayload";
import { TranslationTestProvider } from "~test/support/TranslationTestProvider";

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);

it.each([
	"/desktop/studio/$projectId",
	"/my/studio/$projectId",
	"/editor-demo/studio/$projectId",
] as const)("retains refreshed Editor navigation in %s", async (entry) => {
	const project: ProjectPayloadSchema.Type = {
		projectId: "project:old/žluťoučký svět",
		title: editorTestConfig.meta.title,
		version: {
			major: 1,
			minor: 0,
		},
		createdAtMs: 1,
		updatedAtMs: 1,
		revision: 1,
		config: prepareGameConfigFn(editorTestConfig),
		resources: editorTestResources,
	};
	const fresh = {
		...project,
		projectId: "project:new/nový svět",
		revision: 2,
	};
	const projectAtom = EditorProjectAtom(project.projectId);
	const releaseFn = RendererAtomRegistry.mount(projectAtom);
	RendererAtomRegistry.set(projectAtom, {
		replacement: project,
	});
	const refreshFn = vi.fn(async () => ({
		type: "success",
		value: serializeProjectFn(fresh),
	}));
	vi.stubGlobal("serakki", {
		editor: {
			awaitIdleFn: async () => ({
				type: "success",
				value: undefined,
			}),
			refreshProjectFn: refreshFn,
		},
	});
	const rootRoute = createRootRoute();
	const editorRoute = createRoute({
		getParentRoute: () => rootRoute,
		path: entry,
		component: () => {
			const { projectId } = editorRoute.useParams();
			const refresh = useEditorProjectRefreshController({
				projectId,
				blocked: false,
			});
			useEditorNavigationBlocker();
			return (
				<>
					<button onClick={refresh.refreshFn}>Refresh</button>
					<Outlet />
				</>
			);
		},
	});
	const leafRoute = createRoute({
		getParentRoute: () => editorRoute,
		path: "editor/items/$itemUid/form/$sectionId",
		validateSearch: z.object({
			resourceUid: z.string().optional(),
			merge: z.number().optional(),
		}),
		component: () => <span>{leafRoute.useParams().itemUid}</span>,
	});
	const router = createRouter({
		routeTree: rootRoute.addChildren([
			editorRoute.addChildren([
				leafRoute,
			]),
		]),
		history: createMemoryHistory(),
	});
	const params = {
		projectId: project.projectId,
		itemUid: "item:water/říční voda",
		sectionId: "artwork",
	};
	const search = {
		resourceUid: "artwork:water/blue ?#",
		merge: 2,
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
					<TranslationTestProvider>
						<StudioEntryProvider value={entry}>
							<RouterProvider router={router} />
						</StudioEntryProvider>
					</TranslationTestProvider>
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
		expect(host.textContent).toContain(params.itemUid);
	} finally {
		await act(async () => root.unmount());
		releaseFn();
		host.remove();
		vi.unstubAllGlobals();
	}
});
