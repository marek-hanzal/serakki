import { RegistryContext } from "@effect/atom-react";
import {
	createMemoryHistory,
	createRootRoute,
	createRoute,
	createRouter,
	RouterProvider,
} from "@tanstack/react-router";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { vi } from "vitest";
import { RendererAtomRegistry } from "~/application-runtime/atom/RendererAtomRegistry";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { StudioProjectAtom } from "~studio/authoring-session/atom/StudioProjectAtom";
import { StudioUnsavedChanges } from "~studio/authoring-session/service/StudioUnsavedChanges";
import { StudioHostNavigationProvider } from "~studio/authoring-shell/ui/StudioHostNavigationProvider";
import { useStudioItemSpotlightController } from "~studio/authoring-shell/ui/useStudioItemSpotlightController";
import { useStudioNavigationBlocker } from "~studio/authoring-shell/ui/useStudioNavigationBlocker";
import { useStudioShellCommands } from "~studio/authoring-shell/ui/useStudioShellCommands";
import { useStudioWorkspaceShortcuts } from "~studio/authoring-shell/ui/useStudioWorkspaceShortcuts";
import { releaseCurrentStudioBoardGameFx } from "~studio/studio-board/fx/releaseCurrentStudioBoardGameFx";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { serializeProjectFn } from "~studio/project-authoring/fn/serializeProjectFn";
import { ProjectWriteAdmission } from "~studio/project-authoring/service/ProjectWriteAdmission";
import {
	studioTestPayload,
	studioTestResources,
} from "~test/project-authoring/support/studioTestPayload";
import { StudioEntryProvider } from "~studio/studio-entry/ui/StudioEntryProvider";

export const createFixtureFn = async ({
	workspaceShortcuts = false,
	projectLoaderFn,
	outsideLoaderFn,
}: {
	readonly workspaceShortcuts?: boolean;
	readonly projectLoaderFn?: () => Promise<void>;
	readonly outsideLoaderFn?: () => Promise<void>;
} = {}) => {
	const project = {
		projectId: "spotlight-a",
		title: "Spotlight",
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
		"spotlight-a",
		"spotlight-b",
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
	const awaitIdleFn = vi.fn(async () => ({
		type: "success" as const,
		value: undefined,
	}));
	const refreshProjectFn = vi.fn(async () => ({
		type: "success" as const,
		value: serializeProjectFn({
			...project,
			revision: 2,
		}),
	}));
	vi.stubGlobal("serakkiStudio", {
		lifecycle: {
			readSimulationPauseFn: async () => ({
				revision: 0,
				paused: false,
			}),
			onSimulationPauseFn: () => () => undefined,
		},
		studio: {
			awaitIdleFn,
			refreshProjectFn,
		},
	});
	const unsaved = RendererRuntime.runSync(StudioUnsavedChanges);
	const admission = RendererRuntime.runSync(ProjectWriteAdmission);
	const leaveFn = vi.fn(async () => undefined);
	let controller: useStudioItemSpotlightController.Output | undefined;
	let commands: useStudioShellCommands.Output | undefined;
	const WorkspaceShortcutsProbe = (props: useStudioWorkspaceShortcuts.Props) => {
		useStudioWorkspaceShortcuts(props);
		return null;
	};
	const Probe = () => {
		const { projectId } = studioRoute.useParams();
		const blocker = useStudioNavigationBlocker();
		const shellCommands = useStudioShellCommands({
			projectId,
		});
		const spotlight = useStudioItemSpotlightController({
			projectId,
			enabled:
				!shellCommands.exit.pending &&
				!shellCommands.refresh.pending &&
				!blocker.promptOpen,
			canNavigateFn: shellCommands.canNavigateFn,
		});
		commands = shellCommands;
		controller = spotlight;
		return workspaceShortcuts ? (
			<WorkspaceShortcutsProbe
				projectId={projectId}
				enabled={
					!shellCommands.exit.pending &&
					!shellCommands.refresh.pending &&
					!blocker.promptOpen &&
					!spotlight.open
				}
				canNavigateFn={() => shellCommands.canNavigateFn() && !spotlight.isOpenFn()}
			/>
		) : null;
	};
	const rootRoute = createRootRoute();
	const rootRouteApp = createRoute({
		getParentRoute: () => rootRoute,
		id: "_app",
	});
	const studioRoute = createRoute({
		getParentRoute: () => rootRouteApp,
		path: "/studio/$projectId",
		component: Probe,
	});
	const detailRoute = createRoute({
		getParentRoute: () => studioRoute,
		path: "items/$itemUid/detail/$sectionId",
		component: () => null,
	});
	const outsideRoute = createRoute({
		getParentRoute: () => rootRoute,
		path: "/outside",
		component: () => null,
		loader: outsideLoaderFn,
	});
	const projectRoute = createRoute({
		getParentRoute: () => studioRoute,
		path: "project",
		component: () => null,
		loader: projectLoaderFn,
	});
	const itemsRoute = createRoute({
		getParentRoute: () => studioRoute,
		path: "items/list",
		component: () => null,
	});
	const router = createRouter({
		routeTree: rootRoute.addChildren([
			rootRouteApp.addChildren([
				studioRoute.addChildren([
					detailRoute,
					projectRoute,
					itemsRoute,
				]),
				outsideRoute,
			]),
		]),
		history: createMemoryHistory({
			initialEntries: [
				"/studio/spotlight-a",
			],
		}),
	});
	await router.load();
	const host = document.createElement("div");
	document.body.append(host);
	const root = createRoot(host);
	await act(async () =>
		root.render(
			<RegistryContext.Provider value={RendererAtomRegistry}>
				<StudioHostNavigationProvider
					value={{
						leaveFn,
					}}
				>
					<StudioEntryProvider value="/studio/$projectId">
						<RouterProvider router={router} />
					</StudioEntryProvider>
				</StudioHostNavigationProvider>
			</RegistryContext.Provider>,
		),
	);
	const draftReleases: Array<() => void> = [];
	return {
		router,
		unsaved,
		admission,
		awaitIdleFn,
		refreshProjectFn,
		leaveFn,
		readControllerFn: () => {
			if (controller === undefined) throw new Error("Missing Spotlight.");
			return controller;
		},
		readCommandsFn: () => {
			if (commands === undefined) throw new Error("Missing shell commands.");
			return commands;
		},
		registerDraftFn: async () => {
			let dirty = true;
			const discardFn = vi.fn(() => {
				dirty = false;
			});
			await act(async () => {
				draftReleases.push(
					unsaved.registerFn("spotlight-draft", {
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
