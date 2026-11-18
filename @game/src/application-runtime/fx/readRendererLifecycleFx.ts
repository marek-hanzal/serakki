import { Effect } from "effect";
import { RendererLifecycle } from "~/application-runtime/service/RendererLifecycle";

/** Resolves the required lifecycle capability configured by the composition root. */
export const readRendererLifecycleFx = Effect.fn("readRendererLifecycleFx")(
	() => RendererLifecycle,
);
