import { Effect } from "effect";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { RendererAtomRegistry } from "~/application-runtime/atom/RendererAtomRegistry";
import { HostedGameLayer } from "../layer/HostedGameLayer";
import { bootstrapHostedGameFx } from "./bootstrapHostedGameFx";

/** The admitted physical document owns the only host, registry and mounted Start tree. */
export const acquireHostedGameDocumentFx = Effect.fn("acquireHostedGameDocumentFx")(function* ({
	apiUrl,
	fetchFn,
}: {
	readonly apiUrl: string;
	readonly fetchFn: typeof fetch;
}) {
	yield* Effect.acquireRelease(RendererRuntime.installFx(HostedGameLayer(apiUrl, fetchFn)), () =>
		RendererRuntime.disposeEffect.pipe(
			Effect.ensuring(Effect.sync(() => RendererAtomRegistry.dispose())),
		),
	);
	yield* RendererRuntime.contextEffect;
	yield* Effect.promise((signal) =>
		RendererRuntime.runPromise(bootstrapHostedGameFx(), {
			signal,
		}),
	);
});
