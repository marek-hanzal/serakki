import { Effect } from "effect";
import { RendererLifecycle } from "~/application-runtime/service/RendererLifecycle";
import { RendererLifecycleError } from "~/application-runtime/error/RendererLifecycleError";

/** Forced close intent rejects at the host capability boundary when no native close handshake exists. */
export const requestRendererCloseFx = RendererLifecycle.pipe(
	Effect.flatMap(
		(lifecycle) =>
			lifecycle.requestCloseFx ??
			Effect.fail(
				new RendererLifecycleError({
					operation: "request-close",
					cause: "The selected host does not provide an application close action.",
				}),
			),
	),
);
