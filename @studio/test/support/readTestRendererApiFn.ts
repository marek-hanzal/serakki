import type { TestRendererApi } from "~test/support/type/TestRendererApi";

/** Synthetic hosts install only the callback methods exercised by their scenario. */
export const readTestRendererApiFn = (): TestRendererApi.Api =>
	// biome-ignore lint/nursery/noUnsafeTypeAssertion: Scenarios install the synthetic backend callbacks on the preload global; nothing in the production contract describes them.
	Reflect.get(globalThis, "window")?.serakkiStudio as TestRendererApi.Api;
