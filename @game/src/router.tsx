import { routeTree } from "~/routeTree.gen";
import type { Router } from "@tanstack/react-router";
import { createClientOnlyFn } from "@tanstack/react-start";
import { LoadingScreen } from "~/primitive/ui/LoadingScreen";
import { Effect } from "effect";
import { RendererRuntime } from "~/renderer/service/RendererRuntime";
import { createSerakkiRouterFx } from "~/routing/fx/createSerakkiRouterFx";
import { resolveRouteViewTransitionTypesFn } from "~/routing/fn/resolveRouteViewTransitionTypesFn";
export const getRouter = (): Router<typeof routeTree, "never", false> =>
	Effect.runSync(
		createSerakkiRouterFx({
			routeTree,
			rendererRuntime: RendererRuntime,
			pendingComponent: LoadingScreen,
			retainAppRoutes: true,
			resolveViewTransitionTypesFn: resolveRouteViewTransitionTypesFn,
			activateDocumentFx: (props) =>
				Effect.flatMap(
					Effect.promise(
						createClientOnlyFn(
							() => import("~/renderer/fx/activateDesktopDocumentFx"),
						),
					),
					({ activateDesktopDocumentFx }) => activateDesktopDocumentFx(props),
				),
		}),
	);
