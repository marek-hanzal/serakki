import { RegistryContext } from "@effect/atom-react";
import {
	createMemoryHistory,
	createRootRoute,
	createRoute,
	createRouter,
	RouterProvider,
} from "@tanstack/react-router";
import { act, createContext, use } from "react";
import { createRoot } from "react-dom/client";
import { expect, vi } from "vitest";

import { RendererAtomRegistry } from "~/application-runtime/atom/RendererAtomRegistry";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { StudioProjectAtom } from "~studio/authoring-session/atom/StudioProjectAtom";
import { StudioUnsavedChanges } from "~studio/authoring-session/service/StudioUnsavedChanges";
import { useStudioProjectRefreshController } from "~studio/authoring-session/ui/useStudioProjectRefreshController";
import { useStudioNavigationBlocker } from "~studio/authoring-shell/ui/useStudioNavigationBlocker";
import { releaseCurrentStudioBoardGameFx } from "~studio/studio-board/fx/releaseCurrentStudioBoardGameFx";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { serializeProjectFn } from "~studio/project-authoring/fn/serializeProjectFn";
import { ProjectWriteAdmission } from "~studio/project-authoring/service/ProjectWriteAdmission";
import type { TestStudioProjectTransport } from "~test/support/type/TestStudioProjectTransport";
import {
	studioTestPayload,
	studioTestResources,
} from "~test/project-authoring/support/studioTestPayload";
import { StudioEntryProvider } from "~studio/studio-entry/ui/StudioEntryProvider";

interface Settings {
	readonly blocked: boolean;
	readonly visible: boolean;
}

export const createFixtureFn = async () => {
	const project = {
		projectId: "refresh-a",
		title: studioTestPayload.config.meta.title,
		version: {
			major: 1,
			minor: 0,
		},
		createdAtMs: 1,
		updatedAtMs: 1,
		revision: 1,
		config: prepareGameConfigFn(studioTestPayload.config),
		resources: studioTestResources,
	};
	const releases = [
		"refresh-a",
		"refresh-b",
	].map((projectId) => {
		const atom = StudioProjectAtom(projectId);
		const releaseFn = RendererAtomRegistry.mount(atom);
		RendererAtomRegistry.set(atom, {
			replacement: {
				...project,
				projectId,
			},
		});
		return releaseFn;
	});
	const refreshProjectFn = vi.fn(
		async (request: TestStudioProjectTransport.RefreshProjectRequest) => ({
			type: "success" as const,
			value: serializeProjectFn({
				...project,
				projectId: request.projectId,
				revision: 2,
			}),
		}),
	);
	vi.stubGlobal("serakkiStudio", {
		lifecycle: {
			readSimulationPauseFn: async () => ({
				revision: 0,
				paused: false,
			}),
			onSimulationPauseFn: () => () => undefined,
		},
		studio: {
			awaitIdleFn: async () => ({
				type: "success",
				value: undefined,
			}),
			refreshProjectFn,
		},
	});
	const unsaved = RendererRuntime.runSync(StudioUnsavedChanges);
	const admission = RendererRuntime.runSync(ProjectWriteAdmission);
	const SettingsContext = createContext<Settings>({
		blocked: false,
		visible: true,
	});
	let controller: useStudioProjectRefreshController.Output | undefined;
	const Probe = ({ projectId }: { readonly projectId: string }) => {
		const { blocked } = use(SettingsContext);
		controller = useStudioProjectRefreshController({
			projectId,
			blocked,
		});
		return null;
	};
	const rootRoute = createRootRoute();
	const rootRouteApp = createRoute({
		getParentRoute: () => rootRoute,
		id: "_app",
	});
	const studioRoute = createRoute({
		getParentRoute: () => rootRouteApp,
		path: "/studio/$projectId",
		component: () => {
			const { projectId } = studioRoute.useParams();
			const { visible } = use(SettingsContext);
			useStudioNavigationBlocker();
			return visible ? <Probe projectId={projectId} /> : null;
		},
	});
	const outsideRoute = createRoute({
		getParentRoute: () => rootRoute,
		path: "/outside",
		component: () => null,
	});
	const router = createRouter({
		routeTree: rootRoute.addChildren([
			rootRouteApp.addChildren([
				studioRoute,
				outsideRoute,
			]),
		]),
		history: createMemoryHistory({
			initialEntries: [
				"/studio/refresh-a",
			],
		}),
	});
	await router.load();
	const host = document.createElement("div");
	document.body.append(host);
	const root = createRoot(host);
	const renderFn = (
		settings: Settings = {
			blocked: false,
			visible: true,
		},
	) =>
		act(async () => {
			root.render(
				<RegistryContext.Provider value={RendererAtomRegistry}>
					<SettingsContext.Provider value={settings}>
						<StudioEntryProvider value="/studio/$projectId">
							<RouterProvider router={router} />
						</StudioEntryProvider>
					</SettingsContext.Provider>
				</RegistryContext.Provider>,
			);
		});
	const readControllerFn = () => {
		if (controller === undefined) throw new Error("Refresh controller is missing.");
		return controller;
	};
	await renderFn();
	const draftReleases: Array<() => void> = [];
	return {
		project,
		admission,
		unsaved,
		router,
		refreshProjectFn,
		renderFn,
		readControllerFn,
		registerDraftFn: async () => {
			let dirty = true;
			const discardFn = vi.fn(() => {
				dirty = false;
			});
			await act(async () => {
				draftReleases.push(
					unsaved.registerFn("current-draft", {
						discardFn,
						isDirtyFn: () => dirty,
						isValidFn: () => true,
						ownsRouteFn: () => false,
						saveFn: async () => true,
					}),
				);
			});
			return discardFn;
		},
		navigateFn: (href: string) =>
			act(async () => {
				await router.navigate({
					href,
				});
			}),
		invokeFn: (refreshFn = readControllerFn().refreshFn) =>
			act(async () => {
				refreshFn?.();
			}),
		settleFn: () =>
			act(async () => {
				await vi.waitFor(() => expect(admission.isNavigationBlockedFn()).toBe(false));
			}),
		closeFn: async () => {
			await act(async () => root.unmount());
			await RendererRuntime.runPromise(releaseCurrentStudioBoardGameFx);
			for (const releaseFn of draftReleases) releaseFn();
			for (const releaseFn of releases) releaseFn();
			host.remove();
			vi.unstubAllGlobals();
		},
	};
};
