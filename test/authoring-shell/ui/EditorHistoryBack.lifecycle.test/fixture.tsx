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
import { EditorProjectAtom } from "~/authoring-session/atom/EditorProjectAtom";
import { EditorUnsavedChanges } from "~/authoring-session/service/EditorUnsavedChanges";
import { EditorHistoryBackButton } from "~/authoring-shell/ui/EditorHistoryBackButton";
import { EditorHostNavigationProvider } from "~/authoring-shell/ui/EditorHostNavigationProvider";
import { EditorShell } from "~/authoring-shell/ui/EditorShell";
import { useEditorHistoryBack } from "~/authoring-shell/ui/useEditorHistoryBack";
import { releaseCurrentEditorBoardGameFx } from "~/editor-board/fx/releaseCurrentEditorBoardGameFx";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { serializeProjectFn } from "~/project-authoring/fn/serializeProjectFn";
import { ProjectWriteAdmission } from "~/project-authoring/service/ProjectWriteAdmission";
import {
	editorTestPayload,
	editorTestResources,
} from "~test/project-authoring/support/editorTestPayload";
import { TestRendererLayer } from "~test/support/layer/TestRendererLayer";
import { TranslationTestProvider } from "~test/support/TranslationTestProvider";

vi.mock("~/authoring-session/ui/useEditorProject", () => ({
	useEditorProject: () => ({
		projectId: useParams({
			strict: false,
		}).projectId,
		title: "History",
	}),
}));
vi.mock("~/authoring-form/ui/useEditorItemSearchOptions", () => ({
	useEditorItemSearchOptions: () => ({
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
		config: prepareGameConfigFn(editorTestPayload.config),
		resources: editorTestResources,
	};
	const releases = [
		"back-a",
		"back-b",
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
	const refreshProjectFn = vi.fn(async () => ({
		type: "success" as const,
		value: serializeProjectFn({
			...project,
			revision: 2,
		}),
	}));
	vi.stubGlobal("serakki", {
		lifecycle: {
			readTickTimeFn: async () => performance.now(),
		},
		editor: {
			awaitIdleFn,
			refreshProjectFn,
		},
	});
	window.history.replaceState(null, "", "/desktop/studio/back-a/build");
	const history = createBrowserHistory({
		window,
	});
	const callbacks: Array<(onFallbackFn: () => void) => boolean> = [];
	const fallbackFn = vi.fn();
	const BackProbe = () => {
		const backFn = useEditorHistoryBack();
		useLayoutEffect(() => {
			callbacks.push(backFn);
		}, [
			backFn,
		]);
		return (
			<EditorHistoryBackButton
				data-ui="BackProbe"
				to="/desktop/games"
				onFallbackFn={customFallback ? fallbackFn : undefined}
			/>
		);
	};
	const leaveFn = vi.fn(async () => undefined);
	const rootRoute = createRootRoute();
	const editor = createRoute({
		getParentRoute: () => rootRoute,
		path: "/desktop/studio/$projectId",
		component: () => (
			<EditorShell>
				<Outlet />
			</EditorShell>
		),
		loader: ({ params }) => loaderFn?.(params.projectId),
	});
	const router = createRouter({
		routeTree: rootRoute.addChildren([
			editor.addChildren([
				createRoute({
					getParentRoute: () => editor,
					path: "build",
					component: BackProbe,
				}),
			]),
			createRoute({
				getParentRoute: () => rootRoute,
				path: "/desktop/games",
				component: () => null,
			}),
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
				<TranslationTestProvider>
					<EditorHostNavigationProvider
						value={{
							leaveFn,
						}}
					>
						<RouterProvider router={router} />
					</EditorHostNavigationProvider>
				</TranslationTestProvider>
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
		unsaved: RendererRuntime.runSync(EditorUnsavedChanges),
		admission: RendererRuntime.runSync(ProjectWriteAdmission),
		backFn: () => controlFn("BackProbe").click(),
		exitFn: () => controlFn("EditorExit").click(),
		refreshFn: () => controlFn("EditorProjectRefresh").click(),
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
			await RendererRuntime.runPromise(releaseCurrentEditorBoardGameFx);
			for (const releaseFn of releases) releaseFn();
			host.remove();
			vi.unstubAllGlobals();
		},
	};
};
