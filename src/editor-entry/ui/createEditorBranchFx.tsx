import { createRoute, Outlet, type AnyRoute } from "@tanstack/react-router";
import { Effect } from "effect";
import {
	EditorHostNavigationProvider,
	type EditorHostNavigation,
} from "~/authoring-shell/ui/EditorHostNavigation";
import { createEditorRoutesFx } from "./_route";

/** Every embedded Editor retains the canonical branch identity and its host's guarded exit. */
export const createEditorBranchFx = Effect.fn("createEditorBranchFx")(
	<Parent extends AnyRoute>(parentRoute: Parent, navigation: EditorHostNavigation) =>
		Effect.gen(function* () {
			const editorRoute = createRoute({
				getParentRoute: () => parentRoute,
				path: "editor",
				component: () => (
					<EditorHostNavigationProvider value={navigation}>
						<Outlet />
					</EditorHostNavigationProvider>
				),
			});
			const projectRoute = yield* createEditorRoutesFx(editorRoute);
			return {
				editorRoute: editorRoute.addChildren([
					projectRoute,
				]),
				projectRoute,
			};
		}),
);
