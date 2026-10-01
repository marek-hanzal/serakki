import { Effect, Option } from "effect";
import * as Atom from "effect/reactivity/Atom";

import { EditorProjectHost } from "~/project-authoring/service/EditorProjectHost";
import { EditorServiceStatusAtom } from "~/project-authoring/atom/EditorServiceStatusAtom";

const EditorServiceReadinessTimeoutMs = 2_000;

const readEditorServiceDidNotRespondFn = (): EditorProjectHost.ServiceStatus => ({
	type: "unavailable",
	message: "The editor service did not respond.",
});

/** Reads and publishes editor readiness without ever failing the renderer root. */
export const refreshEditorServiceStatusFx = Effect.flatMap(
	Effect.serviceOption(EditorProjectHost),
	(host) =>
		Option.getOrUndefined(host)?.readServiceStatusFx ??
		Effect.succeed<EditorProjectHost.ServiceStatus>({
			type: "ready",
		}),
).pipe(
	Effect.timeoutOrElse({
		duration: EditorServiceReadinessTimeoutMs,
		orElse: () => Effect.succeed(readEditorServiceDidNotRespondFn()),
	}),
	Effect.catch(() => Effect.succeed(readEditorServiceDidNotRespondFn())),
	Effect.tap((status) => Atom.set(EditorServiceStatusAtom, status)),
);
