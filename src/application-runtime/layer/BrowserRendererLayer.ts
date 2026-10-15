import { Effect, Layer } from "effect";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";
import { RendererAtomRegistry } from "~/application-runtime/atom/RendererAtomRegistry";
import { HttpBackendLayer } from "~/application-runtime/layer/HttpBackendLayer";
import { BackendConnection } from "~/backend-connection/service/BackendConnection";
import { createBackendConnectionFx } from "~/backend-connection/fx/createBackendConnectionFx";
import { RendererLifecycle } from "~/application-runtime/service/RendererLifecycle";
import { createBrowserRendererLifecycleFx } from "~/application-runtime/fx/createBrowserRendererLifecycleFx";
import { Clipboard } from "~/clipboard/service/Clipboard";
import { createBrowserClipboardFx } from "~/clipboard/fx/createBrowserClipboardFx";
import { TickClockFx } from "~/game-tick/context/TickClockFx";

const BrowserHostLayer = Layer.mergeAll(
	Layer.succeed(AtomRegistry.AtomRegistry, RendererAtomRegistry),
	Layer.effect(RendererLifecycle, createBrowserRendererLifecycleFx),
	Layer.effect(Clipboard, createBrowserClipboardFx),
	Layer.succeed(
		TickClockFx,
		Effect.sync(() => performance.now()),
	),
);
/** Browser Studio shares finite HTTP data and supplies document capabilities without local MCP or optimization. */
export const BrowserRendererLayer = (apiUrl: string) =>
	HttpBackendLayer.pipe(
		Layer.provideMerge(
			Layer.effect(
				BackendConnection,
				createBackendConnectionFx({
					baseUrl: apiUrl,
				}).pipe(Effect.orDie),
			),
		),
		Layer.provideMerge(BrowserHostLayer),
	);
