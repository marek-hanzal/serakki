import { Effect, Option } from "effect";
import * as Atom from "effect/reactivity/Atom";

import { StudioProjectHost } from "~/project-authoring/service/StudioProjectHost";
import { StudioServiceStatusAtom } from "~/project-authoring/atom/StudioServiceStatusAtom";

const StudioServiceReadinessTimeoutMs = 2_000;

const readStudioServiceDidNotRespondFn = (): StudioProjectHost.ServiceStatus => ({
	type: "unavailable",
	message: "The Studio service did not respond.",
});

/** Reads and publishes Studio readiness without ever failing the renderer root. */
export const refreshStudioServiceStatusFx = Effect.flatMap(
	Effect.serviceOption(StudioProjectHost),
	(host) =>
		Option.getOrUndefined(host)?.readServiceStatusFx ??
		Effect.succeed<StudioProjectHost.ServiceStatus>({
			type: "ready",
		}),
).pipe(
	Effect.timeoutOrElse({
		duration: StudioServiceReadinessTimeoutMs,
		orElse: () => Effect.succeed(readStudioServiceDidNotRespondFn()),
	}),
	Effect.catch(() => Effect.succeed(readStudioServiceDidNotRespondFn())),
	Effect.tap((status) => Atom.set(StudioServiceStatusAtom, status)),
);
