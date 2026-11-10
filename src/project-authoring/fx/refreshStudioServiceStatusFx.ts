import { Effect, Option } from "effect";

import { StudioProjectHost } from "~/project-authoring/service/StudioProjectHost";

const StudioServiceReadinessTimeoutMs = 2_000;

const readStudioServiceDidNotRespondFn = (): StudioProjectHost.ServiceStatus => ({
	type: "unavailable",
	message: "The Studio service did not respond.",
});

/** Reads current Studio readiness for route admission with a bounded response time. */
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
);
