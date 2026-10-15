import { RegistryContext } from "@effect/atom-react";
import { createMemoryHistory, createRoute, createRouter, redirect } from "@tanstack/react-router";
import { Effect } from "effect";
import { RendererAtomRegistry } from "~/application-runtime/atom/RendererAtomRegistry";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { createEditorBranchFx } from "~/editor-entry/ui/createEditorBranchFx";
import { createEditorRouteSessionFx } from "~/editor-entry/ui/createEditorRouteSessionFx";
import { TranslationContext } from "~/translation/ui/TranslationContext";
import { createBrowserEditorHostFx } from "../fx/createBrowserEditorHostFx";
import { Route, EditorPending } from "./EditorDocument";

/** The frame uses canonical Editor nodes with its own physical document and memory project host. */
export const createBrowserEditorRouterFx = Effect.fn("createBrowserEditorRouterFx")(function* ({
	reloadFn,
}: {
	readonly reloadFn: () => void;
}) {
	const host = yield* createBrowserEditorHostFx();
	const context = {
		rendererRuntime: RendererRuntime,
	};
	const entryRoute = createRoute({
		getParentRoute: () => Route,
		path: "/",
		beforeLoad: () => {
			throw redirect({
				to: "/editor/$projectId/editor/items/list",
				params: {
					projectId: host.projectId,
				},
				replace: true,
			});
		},
	});
	const navigation = {
		leaveFn: async () => reloadFn(),
	};
	const { editorRoute, projectRoute } = yield* createEditorBranchFx(Route, navigation);
	const router = createRouter({
		routeTree: Route.addChildren([
			entryRoute,
			editorRoute,
		]),
		context,
		basepath: "/editor-demo/",
		history: createMemoryHistory({
			initialEntries: [
				"/editor-demo/",
			],
		}),
		trailingSlash: "always",
		defaultPreload: false,
		defaultPendingComponent: EditorPending,
		Wrap: ({ children }) => (
			<TranslationContext.Provider value={host.translator}>
				<RegistryContext.Provider value={RendererAtomRegistry}>
					{children}
				</RegistryContext.Provider>
			</TranslationContext.Provider>
		),
	});
	yield* createEditorRouteSessionFx({
		context,
		router,
		projectRoute,
	});
	const stopCameraWheelFn = (event: WheelEvent) => {
		if (
			event.target instanceof Element &&
			event.target.closest('[data-ui="PixiBoardSurface"]') !== null
		)
			event.stopPropagation();
	};
	yield* Effect.acquireRelease(
		Effect.sync(() =>
			document.addEventListener("wheel", stopCameraWheelFn, {
				capture: true,
				passive: true,
			}),
		),
		() =>
			Effect.sync(() =>
				document.removeEventListener("wheel", stopCameraWheelFn, {
					capture: true,
				}),
			),
	);
	return router;
});
