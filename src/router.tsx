import { Effect, Scope } from "effect";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { createSerakkiRouterFx } from "~/createSerakkiRouterFx";

export const getRouter = () =>
	Effect.runSync(
		createSerakkiRouterFx({
			rendererRuntime: RendererRuntime,
			documentScope: Scope.makeUnsafe(),
		}),
	);
