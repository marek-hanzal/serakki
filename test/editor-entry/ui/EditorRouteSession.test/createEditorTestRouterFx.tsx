import {
	createRootRouteWithContext,
	createRouter,
	Outlet,
	type RouterHistory,
} from "@tanstack/react-router";
import { Effect } from "effect";
import type { RootContext } from "~/application-shell/context/RootContext";
import type { EditorHostNavigation } from "~/authoring-shell/ui/EditorHostNavigation";
import { Canvas } from "~/ui/ui/Canvas";
import { createEditorBranchFx } from "~/editor-entry/ui/createEditorBranchFx";
import { createEditorRouteSessionFx } from "~/editor-entry/ui/createEditorRouteSessionFx";

export namespace createEditorTestRouterFx {
	export interface Props {
		readonly context: RootContext;
		readonly history: RouterHistory;
		readonly navigation: EditorHostNavigation;
	}
}

/** Mount fixture composes real canonical nodes and their production route-session owner. */
export const createEditorTestRouterFx = Effect.fn("createEditorTestRouterFx")(function* ({
	context,
	history,
	navigation,
}: createEditorTestRouterFx.Props) {
	const rootRoute = createRootRouteWithContext<RootContext>()({
		component: () => (
			<Canvas>
				<Outlet />
			</Canvas>
		),
	});
	const { editorRoute, projectRoute } = yield* createEditorBranchFx(rootRoute, navigation);
	const router = createRouter({
		routeTree: rootRoute.addChildren([
			editorRoute,
		]),
		context,
		history,
		isServer: false,
		defaultPreload: false,
	});
	yield* createEditorRouteSessionFx({
		context,
		router,
		projectRoute,
	});
	return router;
});
