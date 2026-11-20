import { createMemoryHistory } from "@tanstack/react-router";
import { createClientOnlyFn } from "@tanstack/react-start";
import { Effect } from "effect";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { LoadingScreen } from "~/primitive/ui/LoadingScreen";
import type { RootContext } from "~web/application-shell/context/RootContext";
import { createWebRouterFx } from "~web/application-shell/fx/createWebRouterFx";
import { waitForVisibleArtworkFx } from "~web/site-artwork/fx/waitForVisibleArtworkFx";
import { routeTree } from "./routeTree.gen";

export const getRouter = (rendererRuntime: RootContext["rendererRuntime"] = RendererRuntime) => {
	const router = Effect.runSync(
		createWebRouterFx({
			routeTree,
			rendererRuntime,
			pendingComponent: LoadingScreen,
			waitForVisibleArtworkFx,
			activateStudioDemoFx: (props) =>
				Effect.flatMap(
					Effect.promise(
						createClientOnlyFn(
							() => import("~web/renderer-bootstrap/fx/activateStudioDemoDocumentFx"),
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
			.some((route) => route.id === "/studio-demo")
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
