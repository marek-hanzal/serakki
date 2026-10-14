import { Effect } from "effect";
import { createBackendConnectionFx } from "~/backend-connection/fx/createBackendConnectionFx";

/** Resolves the configured API only when the renderer host acquires its shared connection. */
export const createRendererBackendConnectionFx = (
	bindClientFn?: (clientId: string) => Promise<void>,
	localEvents = false,
) =>
	Effect.suspend(() =>
		createBackendConnectionFx({
			baseUrl: import.meta.env.VITE_SERAKKI_API_URL ?? `${window.location.origin}/api`,
			bindClientFn,
			localEvents,
		}),
	).pipe(Effect.orDie);
