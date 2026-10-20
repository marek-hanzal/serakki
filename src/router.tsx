import { LoadingScreen } from "~/ui/ui/LoadingScreen";
import { Effect, Scope } from "effect";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { createSerakkiRouterFx } from "~/application-shell/fx/createSerakkiRouterFx";
export const getRouter = () =>
	Effect.runSync(
		createSerakkiRouterFx({
			rendererRuntime: RendererRuntime,
			documentScope: Scope.makeUnsafe(),
			pendingComponent: LoadingScreen,
		}),
	);
