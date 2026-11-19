import { createRouter, Outlet, type RouterHistory } from "@tanstack/react-router";
import { Effect } from "effect";

import { routeTree } from "~studio/routeTree.gen";
import { Route as DesktopRoute } from "~studio/@routes/desktop";
import { Route as StudioRoute } from "~studio/@routes/desktop/studio";
import type { RootContext } from "~studio/application-shell/context/RootContext";
import { StudioHostNavigationProvider } from "~studio/authoring-shell/ui/StudioHostNavigationProvider";
import type { StudioHostNavigation } from "~studio/authoring-shell/type/StudioHostNavigation";
import { Canvas } from "~studio/ui/ui/Canvas";
import { createDocumentRouteSessionFx } from "~studio/application-shell/fx/createDocumentRouteSessionFx";

export namespace createStudioTestRouterFx {
	export interface Props {
		readonly context: RootContext;
		readonly history: RouterHistory;
		readonly navigation: StudioHostNavigation;
	}
}

/** Uses the canonical Start graph; this fixture supplies already-admitted document execution. */
export const createStudioTestRouterFx = Effect.fn("createStudioTestRouterFx")(function* ({
	context,
	history,
	navigation,
}: createStudioTestRouterFx.Props) {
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
			<StudioHostNavigationProvider value={navigation}>
				<Outlet />
			</StudioHostNavigationProvider>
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
