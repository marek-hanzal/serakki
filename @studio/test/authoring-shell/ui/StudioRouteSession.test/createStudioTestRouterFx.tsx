import { createRouter, Outlet, type RouterHistory } from "@tanstack/react-router";
import { Effect } from "effect";

import { routeTree } from "~studio/routeTree.gen";
import { Route as DesktopRoute } from "~studio/@routes/_app";
import { Route as StudioRoute } from "~studio/@routes/_app/studio";
import type { RootContext } from "~/routing/context/RootContext";
import { StudioHostNavigationContext } from "~studio/authoring-shell/ui/StudioHostNavigationContext";
import type { StudioHostNavigation } from "~studio/authoring-shell/type/StudioHostNavigation";
import { Canvas } from "~/primitive/ui/Canvas";
import { createDocumentRouteSessionFx } from "~studio/routing/fx/createDocumentRouteSessionFx";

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
			<StudioHostNavigationContext value={navigation}>
				<Outlet />
			</StudioHostNavigationContext>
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
		retireCommandsFx: Effect.void,
	});
	return router;
});
