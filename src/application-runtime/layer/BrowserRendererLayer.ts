import { Effect, Layer } from "effect";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";
import { RendererAtomRegistry } from "~/application-runtime/atom/RendererAtomRegistry";
import { HttpBackendLayer } from "~/application-runtime/layer/HttpBackendLayer";
import { BackendConnection } from "~/backend-connection/service/BackendConnection";
import { createRendererBackendConnectionFx } from "~/backend-connection/fx/createRendererBackendConnectionFx";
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
const ConnectionLayer = Layer.effect(BackendConnection, createRendererBackendConnectionFx());

/** Browser Studio shares finite HTTP data and supplies document capabilities without local MCP or optimization. */
export const BrowserRendererLayer = HttpBackendLayer.pipe(
	Layer.provideMerge(ConnectionLayer),
	Layer.provideMerge(BrowserHostLayer),
);
