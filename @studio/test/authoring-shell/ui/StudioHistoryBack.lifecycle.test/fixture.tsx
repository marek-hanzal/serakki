import { RegistryContext } from "@effect/atom-react";
import {
	createBrowserHistory,
	createRootRoute,
	createRoute,
	createRouter,
	Outlet,
	RouterProvider,
	useParams,
} from "@tanstack/react-router";
import { Effect } from "effect";
import { act, useLayoutEffect } from "react";
import { createRoot } from "react-dom/client";
import { afterAll, beforeAll, vi } from "vitest";
import { RendererAtomRegistry } from "~/application-runtime/atom/RendererAtomRegistry";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { StudioProjectAtom } from "~studio/authoring-session/atom/StudioProjectAtom";
import { StudioUnsavedChanges } from "~studio/authoring-session/service/StudioUnsavedChanges";
import { StudioHistoryBackButton } from "~studio/authoring-shell/ui/StudioHistoryBackButton";
import { StudioHostNavigationProvider } from "~studio/authoring-shell/ui/StudioHostNavigationProvider";
import { StudioShell } from "~studio/authoring-shell/ui/StudioShell";
import { useStudioHistoryBack } from "~studio/authoring-shell/ui/useStudioHistoryBack";
import { releaseCurrentStudioBoardGameFx } from "~studio/studio-board/fx/releaseCurrentStudioBoardGameFx";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { serializeProjectFn } from "~studio/project-authoring/fn/serializeProjectFn";
import { ProjectWriteAdmission } from "~studio/project-authoring/service/ProjectWriteAdmission";
import {
	studioTestPayload,
	studioTestResources,
} from "~test/project-authoring/support/studioTestPayload";
import { TestRendererLayer } from "~test/support/layer/TestRendererLayer";
import { StudioEntryProvider } from "~studio/studio-entry/ui/StudioEntryProvider";

vi.mock("~studio/authoring-session/ui/useStudioProject", () => ({
	useStudioProject: () => ({
		projectId: useParams({
			strict: false,
		}).projectId,
		title: "History",
	}),
}));
vi.mock("~studio/authoring-form/ui/useStudioItemSearchOptions", () => ({
	useStudioItemSearchOptions: () => ({
		items: new Map(),
		options: [],
	}),
}));
Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);
beforeAll(() => {
	Effect.runSync(RendererRuntime.installFx(TestRendererLayer));
	RendererRuntime.runSync(Effect.void);
});
afterAll(() => RendererRuntime.dispose());

export const createFixtureFn = async ({
	loaderFn,
	customFallback = false,
}: {
	readonly loaderFn?: (projectId: string) => Promise<void> | undefined;
	readonly customFallback?: boolean;
} = {}) => {
	const project = {
		projectId: "back-a",
		title: "Back",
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
		"back-a",
		"back-b",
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
	window.history.replaceState(null, "", "/studio/back-a/build");
	const history = createBrowserHistory({
		window,
	});
	const callbacks: Array<(onFallbackFn: () => void) => boolean> = [];
	const fallbackFn = vi.fn();
	const BackProbe = () => {
		const backFn = useStudioHistoryBack();
		useLayoutEffect(() => {
			callbacks.push(backFn);
		}, [
			backFn,
		]);
		return (
			<StudioHistoryBackButton
				data-ui="BackProbe"
				to="/projects"
				onFallbackFn={customFallback ? fallbackFn : undefined}
			/>
		);
	};
	const leaveFn = vi.fn(async () => undefined);
	const rootRoute = createRootRoute();
	const rootRouteApp = createRoute({
		getParentRoute: () => rootRoute,
		id: "_app",
	});
	const studio = createRoute({
		getParentRoute: () => rootRouteApp,
		path: "/studio/$projectId",
		component: () => (
			<StudioShell>
				<Outlet />
			</StudioShell>
		),
		loader: ({ params }) => loaderFn?.(params.projectId),
	});
	const router = createRouter({
		routeTree: rootRoute.addChildren([
			rootRouteApp.addChildren([
				studio.addChildren([
					createRoute({
						getParentRoute: () => studio,
						path: "build",
						component: BackProbe,
					}),
				]),
				createRoute({
					getParentRoute: () => rootRoute,
					path: "/projects",
					component: () => null,
				}),
			]),
		]),
		history,
		defaultPendingMs: 60000,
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
	const controlFn = (dataUi: string) => {
		const control = host.querySelector<HTMLElement>(`[data-ui="${dataUi}"]`);
		if (control === null) throw new Error(`Missing ${dataUi}.`);
		return control;
	};
	return {
		router,
		host,
		callbacks,
		fallbackFn,
		awaitIdleFn,
		refreshProjectFn,
		leaveFn,
		unsaved: RendererRuntime.runSync(StudioUnsavedChanges),
		admission: RendererRuntime.runSync(ProjectWriteAdmission),
		backFn: () => controlFn("BackProbe").click(),
		exitFn: () => controlFn("StudioExit").click(),
		refreshFn: () => controlFn("StudioProjectRefresh").click(),
		navigateFn: (href: string) =>
			act(async () => {
				await router.navigate({
					href,
				});
				history.flush();
			}),
		closeFn: async () => {
			await act(async () => root.unmount());
			history.destroy();
			await RendererRuntime.runPromise(releaseCurrentStudioBoardGameFx);
			for (const releaseFn of releases) releaseFn();
			host.remove();
			vi.unstubAllGlobals();
		},
	};
};
