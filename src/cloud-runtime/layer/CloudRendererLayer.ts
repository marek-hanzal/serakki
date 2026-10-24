import { NoPlatformOverlayLayer } from "~/platform-overlay/layer/NoPlatformOverlayLayer";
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
import { RemoteFileSystem } from "~/remote-filesystem/service/RemoteFileSystem";
import { createRemoteFileSystemFx } from "~/remote-filesystem/fx/createRemoteFileSystemFx";
import { TickClockFx } from "~/game-tick/context/TickClockFx";
import { createMyViewportTickClockFx } from "~/my/fx/createMyViewportTickClockFx";
import { ApplicationDiagnostics } from "~/application-diagnostics/service/ApplicationDiagnostics";
import { GameIncidentStorage } from "~/installed-game/service/GameIncidentStorage";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import { NoPlatformIdentityLayer } from "~/platform-identity/layer/NoPlatformIdentityLayer";

const BrowserHostLayer = Layer.mergeAll(
	NoPlatformIdentityLayer,
	NoPlatformOverlayLayer,
	Layer.succeed(ApplicationDiagnostics, {
		writeApplicationLogFx: () => Effect.void,
		writeDiagnosticRecordFx: () => Effect.void,
	}),
	Layer.succeed(GameIncidentStorage, {
		writeFx: () => Effect.void,
	}),
	Layer.succeed(AtomRegistry.AtomRegistry, RendererAtomRegistry),
	Layer.effect(RendererLifecycle, createBrowserRendererLifecycleFx),
	Layer.effect(Clipboard, createBrowserClipboardFx),
	Layer.effect(TickClockFx, createMyViewportTickClockFx()),
);
/** The cloud document installs shared Game and Studio capabilities once; routes borrow child sessions. */
export const CloudRendererLayer = (
	apiUrl: string,
	accountId: IdSchema.Type,
	fetchFn: typeof fetch = fetch,
) =>
	HttpBackendLayer.pipe(
		Layer.provideMerge(
			Layer.effect(
				RemoteFileSystem,
				Effect.flatMap(BackendConnection, (connection) =>
					createRemoteFileSystemFx(connection, undefined, accountId),
				),
			),
		),
		Layer.provideMerge(
			Layer.effect(
				BackendConnection,
				createBackendConnectionFx({
					baseUrl: apiUrl,
					localClient: false,
					fetchFn,
				}).pipe(Effect.orDie),
			),
		),
		Layer.provideMerge(BrowserHostLayer),
	);
