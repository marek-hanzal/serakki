import { IdKeySchema } from "~/game-value/schema/IdKeySchema";
import { RegistryContext, useAtomValue } from "@effect/atom-react";
import { HotkeysProvider } from "@tanstack/react-hotkeys";
import {
	createMemoryHistory,
	createRootRoute,
	createRoute,
	createRouter,
	Outlet,
	RouterProvider,
	useParams,
} from "@tanstack/react-router";
import { Effect } from "effect";
import { act, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterAll, beforeAll, vi } from "vitest";
import { RendererAtomRegistry } from "~/application-runtime/atom/RendererAtomRegistry";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { StudioProjectAtom } from "~studio/authoring-session/atom/StudioProjectAtom";
import { StudioHostNavigationProvider } from "~studio/authoring-shell/ui/StudioHostNavigationProvider";
import { StudioShell } from "~studio/authoring-shell/ui/StudioShell";
import { releaseCurrentStudioBoardGameFx } from "~studio/studio-board/fx/releaseCurrentStudioBoardGameFx";
import { createStudioProjectIdItemsItemUidDetailSectionIdRouteFn } from "~studio/studio-entry/ui/createStudioProjectIdItemsItemUidDetailSectionIdRouteFn";
import { createStudioProjectIdItemsListRouteFn } from "~studio/studio-entry/ui/createStudioProjectIdItemsListRouteFn";
import { createStudioProjectIdItemsListViewFn } from "~studio/studio-entry/ui/createStudioProjectIdItemsListViewFn";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { serializeProjectFn } from "~studio/project-authoring/fn/serializeProjectFn";
import type { TestStudioProjectTransport } from "~test/support/type/TestStudioProjectTransport";
import { ProjectWriteAdmission } from "~studio/project-authoring/service/ProjectWriteAdmission";
import { useTestStudioProjectSearch } from "~test/authoring-session/support/useTestStudioProjectSearch";
import {
	studioTestPayload,
	studioTestResources,
} from "~test/project-authoring/support/studioTestPayload";
import { TestRendererLayer } from "~test/support/layer/TestRendererLayer";
import { StudioEntryProvider } from "~studio/studio-entry/ui/StudioEntryProvider";

const useFixtureProject = () => {
	const { projectId } = useParams({
		strict: false,
	});
	if (projectId === undefined) throw new Error("Missing project identity.");
	return useAtomValue(StudioProjectAtom(projectId));
};
vi.mock("~studio/authoring-session/ui/useStudioProject", () => ({
	useStudioProject: () => useFixtureProject(),
}));
vi.mock("~studio/authoring-session/ui/useStudioProjectSearch", () => ({
	useStudioProjectSearch: () => useTestStudioProjectSearch(useFixtureProject()),
}));
vi.mock("~studio/authoring-form/ui/StudioItemThumbnail", () => ({
	StudioItemThumbnail: () => null,
}));
Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);
beforeAll(() => {
	Effect.runSync(RendererRuntime.installFx(TestRendererLayer));
	RendererRuntime.runSync(Effect.void);
});
afterAll(() => RendererRuntime.dispose());

export const createFixtureFn = async ({
	initialPath = "/studio/view-a/items/list?query=water",
	projectLoaderFn,
	filterLoaderFn,
	outsideLoaderFn,
	detailViewFn,
	formViewFn,
	onErrorFn,
}: {
	readonly initialPath?: string;
	readonly projectLoaderFn?: (projectId: string) => Promise<void> | undefined;
	readonly filterLoaderFn?: (view?: string) => Promise<void> | undefined;
	readonly outsideLoaderFn?: () => Promise<void>;
	readonly detailViewFn?: () => ReactNode;
	readonly formViewFn?: () => ReactNode;
	readonly onErrorFn?: (error: unknown) => void;
} = {}) => {
	const project = {
		projectId: "view-a",
		title: "View",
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
		"view-a",
		"view-b",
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
	const refreshProjectFn = vi.fn(
		async (): Promise<{
			readonly type: "success";
			readonly value: TestStudioProjectTransport.Project;
		}> => ({
			type: "success" as const,
			value: serializeProjectFn({
				...project,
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
			awaitIdleFn,
			refreshProjectFn,
			listNotesFn: async () => ({
				type: "success",
				value: [],
			}),
			onProjectChangedFn: () => () => undefined,
		},
	});
	vi.stubGlobal(
		"ResizeObserver",
		class {
			observe() {}
			unobserve() {}
			disconnect() {}
		},
	);
	const leaveFn = vi.fn(async () => undefined);
	const rootRoute = createRootRoute({
		errorComponent: ({ error }) => {
			onErrorFn?.(error);
			return null;
		},
	});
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
		loader: ({ params }) => projectLoaderFn?.(params.projectId),
	});
	const routeId = "/_app/studio/$projectId/items/list";
	const list = createRoute({
		getParentRoute: () => studio,
		path: "items/list",
		validateSearch: createStudioProjectIdItemsListRouteFn(routeId).options.validateSearch,
		...createStudioProjectIdItemsListViewFn(routeId),
		loaderDeps: ({ search }) => ({
			view: search.view,
		}),
		loader: ({ deps }) => filterLoaderFn?.(deps.view),
	});
	const router = createRouter({
		routeTree: rootRoute.addChildren([
			rootRouteApp.addChildren([
				studio.addChildren([
					list,
					createRoute({
						getParentRoute: () => studio,
						path: "project",
						component: () => null,
					}),
					createRoute({
						getParentRoute: () => studio,
						path: "items/$itemUid/form/$sectionId",
						component: () => formViewFn?.(),
					}),
					createRoute({
						getParentRoute: () => studio,
						path: "items/$itemUid/detail/$sectionId",
						params: {
							parse: (params) => ({
								...params,
								itemUid: IdKeySchema.parse(params.itemUid),
							}),
							stringify: (params) => ({
								...params,
								itemUid: String(params.itemUid),
							}),
						},
						validateSearch: createStudioProjectIdItemsItemUidDetailSectionIdRouteFn(
							"/_app/studio/$projectId/items/$itemUid/detail/$sectionId",
						).options.validateSearch,
						component: () => detailViewFn?.(),
					}),
				]),
				createRoute({
					getParentRoute: () => rootRoute,
					path: "/outside",
					component: () => null,
					loader: outsideLoaderFn,
				}),
			]),
		]),
		history: createMemoryHistory({
			initialEntries: [
				initialPath,
			],
		}),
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
					<HotkeysProvider>
						<StudioEntryProvider value="/studio/$projectId">
							<RouterProvider router={router} />
						</StudioEntryProvider>
					</HotkeysProvider>
				</StudioHostNavigationProvider>
			</RegistryContext.Provider>,
		),
	);
	const buttonFn = (dataUi: string) => {
		const button = host.querySelector<HTMLButtonElement>(`[data-ui="${dataUi}"]`);
		if (button === null) throw new Error(`Missing ${dataUi}.`);
		return button;
	};
	return {
		router,
		host,
		awaitIdleFn,
		refreshProjectFn,
		leaveFn,
		admission: RendererRuntime.runSync(ProjectWriteAdmission),
		exitFn: () => buttonFn("StudioExit").click(),
		refreshFn: () => buttonFn("StudioProjectRefresh").click(),
		isPendingFn: () => buttonFn("StudioExit").disabled,
		viewButtonFn: (view: "name" | "with-note") => {
			const button = host.querySelector<HTMLButtonElement>(
				`[data-ui="StudioItemView"][data-action="open section ${view}"]`,
			);
			if (button === null) throw new Error(`Missing ${view}.`);
			return button;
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
			for (const releaseFn of releases) releaseFn();
			host.remove();
			vi.unstubAllGlobals();
		},
	};
};
