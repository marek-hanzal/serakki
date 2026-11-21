import { routeTree } from "~studio/routeTree.gen";
import type { Router } from "@tanstack/react-router";
import { createClientOnlyFn } from "@tanstack/react-start";
import { LoadingScreen } from "~/primitive/ui/LoadingScreen";
import { Effect } from "effect";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { createSerakkiRouterFx } from "~/application-shell/fx/createSerakkiRouterFx";
import { ScrollToTopSelectors } from "~studio/application-shell/constant/ScrollToTopSelectors";
import { resolveRouteViewTransitionTypesFx } from "~studio/application-shell/fx/resolveRouteViewTransitionTypesFx";
export const getRouter = (): Router<typeof routeTree, "never", false> =>
	Effect.runSync(
		createSerakkiRouterFx({
			routeTree,
			rendererRuntime: RendererRuntime,
			pendingComponent: LoadingScreen,
			retainAppRoutes: true,
			scrollToTopSelectors: ScrollToTopSelectors,
			resolveViewTransitionTypesFx: resolveRouteViewTransitionTypesFx,
			activateDocumentFx: (props) =>
				Effect.flatMap(
					Effect.promise(
						createClientOnlyFn(
							() => import("~studio/renderer-bootstrap/fx/activateDesktopDocumentFx"),
						),
					),
					({ activateDesktopDocumentFx }) => activateDesktopDocumentFx(props),
				),
		}),
	);
