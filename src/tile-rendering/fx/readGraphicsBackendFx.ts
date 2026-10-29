import { Effect } from "effect";
import { isWebGPUSupported } from "pixi.js";

/** One admission policy for Launcher and Board: float light targets and MAX masks require GL2. */
export const readGraphicsBackendFx = Effect.fn("readGraphicsBackendFx")(function* () {
	const webgl = yield* Effect.sync(() => {
		let context: WebGL2RenderingContext | null = null;
		try {
			context = document.createElement("canvas").getContext("webgl2", {
				antialias: true,
				powerPreference: "high-performance",
			});
			return context?.getExtension("EXT_color_buffer_float") != null;
		} catch {
			return false;
		} finally {
			context?.getExtension("WEBGL_lose_context")?.loseContext();
		}
	});
	if (webgl) return "webgl" as const;
	return (yield* Effect.promise(() => isWebGPUSupported())) ? ("webgpu" as const) : undefined;
});
