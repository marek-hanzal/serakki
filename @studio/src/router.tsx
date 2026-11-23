import { routeTree } from "~studio/routeTree.gen";
import type { Router } from "@tanstack/react-router";
import { createClientOnlyFn } from "@tanstack/react-start";
import { LoadingScreen } from "~/primitive/ui/LoadingScreen";
import { Effect } from "effect";
import { RendererRuntime } from "~/renderer/service/RendererRuntime";
import { createSerakkiRouterFx } from "~/routing/fx/createSerakkiRouterFx";
import { ScrollToTopSelectors } from "~studio/routing/constant/ScrollToTopSelectors";
import { resolveRouteViewTransitionTypesFn } from "~studio/routing/fn/resolveRouteViewTransitionTypesFn";
export const getRouter = (): Router<typeof routeTree, "never", false> =>
	Effect.runSync(
		createSerakkiRouterFx({
			routeTree,
			rendererRuntime: RendererRuntime,
			pendingComponent: LoadingScreen,
			retainAppRoutes: true,
			scrollToTopSelectors: ScrollToTopSelectors,
			resolveViewTransitionTypesFn: resolveRouteViewTransitionTypesFn,
			activateDocumentFx: (props) =>
				Effect.flatMap(
					Effect.promise(
						createClientOnlyFn(
							() => import("~studio/renderer/fx/activateDesktopDocumentFx"),
						),
					),
					({ activateDesktopDocumentFx }) => activateDesktopDocumentFx(props),
				),
		}),
	);
