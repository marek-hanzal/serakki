import { routeTree } from "~game-route-tree";
import { createClientOnlyFn } from "@tanstack/react-start";
import { LoadingScreen } from "~/ui/ui/LoadingScreen";
import { Effect, Scope } from "effect";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { createSerakkiRouterFx } from "~/application-shell/fx/createSerakkiRouterFx";
export const getRouter = () =>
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
							() => import("~/renderer-bootstrap/fx/activateDesktopDocumentFx"),
						),
					),
					({ activateDesktopDocumentFx }) => activateDesktopDocumentFx(props),
				),
		}),
	);
