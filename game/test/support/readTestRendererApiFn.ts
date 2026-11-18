import type { TestRendererApi } from "~test/support/type/TestRendererApi";

/** Synthetic hosts install only the callback methods exercised by their scenario. */
export const readTestRendererApiFn = (): TestRendererApi.Api =>
	// biome-ignore lint/nursery/noUnsafeTypeAssertion: Scenarios install the explicitly owned synthetic callback host; it is independent of the production preload contract.
	Reflect.get(globalThis, "window")?.serakki as unknown as TestRendererApi.Api;
