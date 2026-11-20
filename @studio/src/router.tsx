import { routeTree } from "~studio/routeTree.gen";
import type { Router } from "@tanstack/react-router";
import { createClientOnlyFn } from "@tanstack/react-start";
import { LoadingScreen } from "~/primitive/ui/LoadingScreen";
import { Effect, Scope } from "effect";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { createSerakkiRouterFx } from "~studio/application-shell/fx/createSerakkiRouterFx";
export const getRouter = (): Router<typeof routeTree, "never", false> =>
	Effect.runSync(
		createSerakkiRouterFx({
			routeTree,
			rendererRuntime: RendererRuntime,
			documentScope: Scope.makeUnsafe(),
			pendingComponent: LoadingScreen,
			activateDesktopFx: (props) =>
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
