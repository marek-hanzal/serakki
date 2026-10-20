import { createRouter, Outlet, type RouterHistory } from "@tanstack/react-router";
import { Effect } from "effect";

import { routeTree } from "~/_route";
import { Route as DesktopRoute } from "~/@routes/desktop";
import { Route as StudioRoute } from "~/@routes/desktop/studio";
import type { RootContext } from "~/application-shell/context/RootContext";
import { EditorHostNavigationProvider } from "~/authoring-shell/ui/EditorHostNavigationProvider";
import type { EditorHostNavigation } from "~/authoring-shell/type/EditorHostNavigation";
import { Canvas } from "~/ui/ui/Canvas";
import { createDocumentRouteSessionFx } from "~/application-shell/fx/createDocumentRouteSessionFx";

export namespace createEditorTestRouterFx {
	export interface Props {
		readonly context: RootContext;
		readonly history: RouterHistory;
		readonly navigation: EditorHostNavigation;
	}
}

/** Uses the canonical Start graph; this fixture supplies already-admitted document execution. */
export const createEditorTestRouterFx = Effect.fn("createEditorTestRouterFx")(function* ({
	context,
	history,
	navigation,
}: createEditorTestRouterFx.Props) {
	DesktopRoute.options.beforeLoad = async () => ({
		rendererRuntime: router.options.context.rendererRuntime,
	});
	DesktopRoute.update({
		component: () => (
			<Canvas>
				<Outlet />
			</Canvas>
		),
	});
	StudioRoute.options.beforeLoad = async () => undefined;
	StudioRoute.update({
		component: () => (
			<EditorHostNavigationProvider value={navigation}>
				<Outlet />
			</EditorHostNavigationProvider>
		),
	});
	const router = createRouter({
		routeTree,
		context,
		history,
		isServer: false,
		defaultPreload: false,
	});
	yield* createDocumentRouteSessionFx({
		context,
		router,
	});
	return router;
});
