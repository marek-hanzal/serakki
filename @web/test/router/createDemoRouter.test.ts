// @vitest-environment jsdom
import { Effect, Layer, ManagedRuntime } from "effect";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";
import { afterEach, describe, expect, it, vi } from "vitest";
import { getRouter } from "~web/router";
import { createMemoryStudioLayerFx } from "~web/studio-demo/fx/createMemoryStudioLayerFx";
import { WebsiteRendererLayer } from "~web/website-runtime/layer/WebsiteRendererLayer";

const originalUrl = window.location.href;
const runtimes: Array<{
	dispose: () => Promise<void>;
}> = [];

const createRouter = () => {
	const rendererRuntime = ManagedRuntime.make(
		Layer.unwrap(
			createMemoryStudioLayerFx({
				projects: [],
				resources: [],
				createObjectUrlFn: () => "blob:web-test",
				revokeObjectUrlFn: () => undefined,
			}).pipe(Effect.orDie),
		).pipe(Layer.provideMerge(WebsiteRendererLayer), Layer.provideMerge(AtomRegistry.layer)),
	);
	runtimes.push(rendererRuntime);
	return getRouter(rendererRuntime);
};

afterEach(async () => {
	for (const runtime of runtimes.splice(0)) await runtime.dispose();
	vi.restoreAllMocks();
	window.history.replaceState(null, "", originalUrl);
});

describe("web Studio router", () => {
	it("keeps tool navigation inside the physical demo entry", async () => {
		window.history.replaceState(null, "", "/studio-demo/");
		const entryUrl = window.location.href;
		const router = createRouter();
		router.update({
			context: {
				...router.options.context,
				documentActivationFx: Effect.succeed({
					demoProjectId: "project",
					rendererRuntime: router.options.context.rendererRuntime,
				}),
			},
		});
		await router.load();
		expect(router.state.location.pathname).toBe("/studio/project");
		await router.navigate({
			to: "/studio/$projectId/visual/$visualType",
			params: {
				projectId: "project",
				visualType: "image",
			},
		});
		expect(router.state.location.pathname).toBe("/studio/project/visual/image");
		expect(window.location.href).toBe(entryUrl);
	});
});
