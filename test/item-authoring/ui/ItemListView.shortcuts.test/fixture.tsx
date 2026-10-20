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
import { EditorProjectAtom } from "~/authoring-session/atom/EditorProjectAtom";
import { EditorHostNavigationProvider } from "~/authoring-shell/ui/EditorHostNavigationProvider";
import { EditorShell } from "~/authoring-shell/ui/EditorShell";
import { releaseCurrentEditorBoardGameFx } from "~/editor-board/fx/releaseCurrentEditorBoardGameFx";
import { createStudioProjectIdEditorItemsItemUidDetailSectionIdRouteFn } from "~/editor-entry/ui/createStudioProjectIdEditorItemsItemUidDetailSectionIdRouteFn";
import { createStudioProjectIdEditorItemsListRouteFn } from "~/editor-entry/ui/createStudioProjectIdEditorItemsListRouteFn";
import { createStudioProjectIdEditorItemsListViewFn } from "~/editor-entry/ui/createStudioProjectIdEditorItemsListViewFn";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { serializeProjectFn } from "~/project-authoring/fn/serializeProjectFn";
import type { TestEditorProjectTransport } from "~test/support/type/TestEditorProjectTransport";
import { ProjectWriteAdmission } from "~/project-authoring/service/ProjectWriteAdmission";
import { useTestEditorProjectSearch } from "~test/authoring-session/support/useTestEditorProjectSearch";
import {
	editorTestPayload,
	editorTestResources,
} from "~test/project-authoring/support/editorTestPayload";
import { TestRendererLayer } from "~test/support/layer/TestRendererLayer";
import { TranslationTestProvider } from "~test/support/TranslationTestProvider";

const useFixtureProject = () => {
	const { projectId } = useParams({
		strict: false,
	});
	if (projectId === undefined) throw new Error("Missing project identity.");
	return useAtomValue(EditorProjectAtom(projectId));
};
vi.mock("~/authoring-session/ui/useEditorProject", () => ({
	useEditorProject: () => useFixtureProject(),
}));
vi.mock("~/authoring-session/ui/useEditorProjectSearch", () => ({
	useEditorProjectSearch: () => useTestEditorProjectSearch(useFixtureProject()),
}));
vi.mock("~/authoring-form/ui/EditorItemThumbnail", () => ({
	EditorItemThumbnail: () => null,
}));
Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);
beforeAll(() => {
	Effect.runSync(RendererRuntime.installFx(TestRendererLayer));
	RendererRuntime.runSync(Effect.void);
});
afterAll(() => RendererRuntime.dispose());

export const createFixtureFn = async ({
	initialPath = "/desktop/studio/view-a/editor/items/list?query=water",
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
		config: prepareGameConfigFn(editorTestPayload.config),
		resources: editorTestResources,
	};
	const releases = [
		"view-a",
		"view-b",
	].map((projectId) => {
		const atom = EditorProjectAtom(projectId);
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
			readonly value: TestEditorProjectTransport.Project;
		}> => ({
			type: "success" as const,
			value: serializeProjectFn({
				...project,
				revision: 2,
			}),
		}),
	);
	vi.stubGlobal("serakki", {
		lifecycle: {
			readTickTimeFn: async () => performance.now(),
		},
		editor: {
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
	const editor = createRoute({
		getParentRoute: () => rootRoute,
		path: "/desktop/studio/$projectId",
		component: () => (
			<EditorShell>
				<Outlet />
			</EditorShell>
		),
		loader: ({ params }) => projectLoaderFn?.(params.projectId),
	});
	const routeId = "/desktop/studio/$projectId/editor/items/list";
	const list = createRoute({
		getParentRoute: () => editor,
		path: "editor/items/list",
		validateSearch: createStudioProjectIdEditorItemsListRouteFn(routeId).options.validateSearch,
		...createStudioProjectIdEditorItemsListViewFn(routeId),
		loaderDeps: ({ search }) => ({
			view: search.view,
		}),
		loader: ({ deps }) => filterLoaderFn?.(deps.view),
	});
	const router = createRouter({
		routeTree: rootRoute.addChildren([
			editor.addChildren([
				list,
				createRoute({
					getParentRoute: () => editor,
					path: "project",
					component: () => null,
				}),
				createRoute({
					getParentRoute: () => editor,
					path: "editor/items/$itemUid/form/$sectionId",
					component: () => formViewFn?.(),
				}),
				createRoute({
					getParentRoute: () => editor,
					path: "editor/items/$itemUid/detail/$sectionId",
					validateSearch: createStudioProjectIdEditorItemsItemUidDetailSectionIdRouteFn(
						"/desktop/studio/$projectId/editor/items/$itemUid/detail/$sectionId",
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
				<TranslationTestProvider>
					<EditorHostNavigationProvider
						value={{
							leaveFn,
						}}
					>
						<HotkeysProvider>
							<RouterProvider router={router} />
						</HotkeysProvider>
					</EditorHostNavigationProvider>
				</TranslationTestProvider>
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
		exitFn: () => buttonFn("EditorExit").click(),
		refreshFn: () => buttonFn("EditorProjectRefresh").click(),
		isPendingFn: () => buttonFn("EditorExit").disabled,
		viewButtonFn: (view: "name" | "with-note") => {
			const button = host.querySelector<HTMLButtonElement>(
				`[data-ui="EditorItemView"][data-action="open section ${view}"]`,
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
			await RendererRuntime.runPromise(releaseCurrentEditorBoardGameFx);
			for (const releaseFn of releases) releaseFn();
			host.remove();
			vi.unstubAllGlobals();
		},
	};
};
