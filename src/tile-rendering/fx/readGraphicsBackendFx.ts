import { Effect } from "effect";

/** Launcher and Board share the same required WebGPU adapter admission. */
export const readGraphicsBackendFx = Effect.fn("readGraphicsBackendFx")(() =>
	Effect.tryPromise({
		try: async () =>
			navigator.gpu !== undefined &&
			(await navigator.gpu.requestAdapter({
				powerPreference: "high-performance",
			})) !== null,
		catch: () => false,
	}).pipe(
		Effect.catch(() => Effect.succeed(false)),
		Effect.map((supported) => (supported ? ("webgpu" as const) : undefined)),
	),
);
