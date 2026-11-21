import { createMemoryHistory } from "@tanstack/react-router";
import { createClientOnlyFn } from "@tanstack/react-start";
import { Effect } from "effect";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import type { RootContext } from "~/application-shell/context/RootContext";
import { createSerakkiRouterFx } from "~/application-shell/fx/createSerakkiRouterFx";
import { LoadingScreen } from "~/primitive/ui/LoadingScreen";
import { ScrollToTopSelectors } from "~studio/application-shell/constant/ScrollToTopSelectors";
import { resolveRouteViewTransitionTypesFx } from "~web/application-shell/fx/resolveRouteViewTransitionTypesFx";
import { waitForVisibleArtworkFx } from "~web/site-artwork/fx/waitForVisibleArtworkFx";
import type { StudioDemoActivation } from "~web/studio-demo/type/StudioDemoActivation";
import { routeTree } from "./routeTree.gen";

export const getRouter = (rendererRuntime: RootContext["rendererRuntime"] = RendererRuntime) => {
	const router = Effect.runSync(
		createSerakkiRouterFx<typeof routeTree, StudioDemoActivation>({
			routeTree,
			rendererRuntime,
			pendingComponent: LoadingScreen,
			// The demo document shows the pending screen while its memory project activates.
			retainAppRoutes: false,
			scrollToTopSelectors: ScrollToTopSelectors,
			resolveViewTransitionTypesFx: resolveRouteViewTransitionTypesFx,
			afterViewTransitionUpdateFx: waitForVisibleArtworkFx,
			activateDocumentFx: (props) =>
				Effect.flatMap(
					Effect.promise(
						createClientOnlyFn(
							() => import("~web/studio-demo/fx/activateStudioDemoDocumentFx"),
						),
					),
					({ activateStudioDemoDocumentFx }) => activateStudioDemoDocumentFx(props),
				),
		}),
	);
	if (
		typeof window !== "undefined" &&
		router
			.getMatchedRoutes(router.parseLocation(router.history.location).pathname)[0]
			.some((route) => route.id === "/_app")
	) {
		router.update({
			context: router.options.context,
			history: createMemoryHistory({
				initialEntries: [
					router.history.location.href,
				],
			}),
		});
	}
	return router;
};
