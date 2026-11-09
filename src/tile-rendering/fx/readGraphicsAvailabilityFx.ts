import { Effect } from "effect";

/** Launcher and Board share the same required WebGPU adapter admission. */
export const readGraphicsAvailabilityFx = Effect.fn("readGraphicsAvailabilityFx")(() =>
	Effect.tryPromise({
		try: async () =>
			navigator.gpu !== undefined &&
			(await navigator.gpu.requestAdapter({
				powerPreference: "high-performance",
			})) !== null,
		catch: () => false,
	}).pipe(
		Effect.catch(() => Effect.succeed(false)),
	),
);
