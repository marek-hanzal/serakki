import { routeTree } from "~/routeTree.gen";
// @vitest-environment jsdom
import { LoadingScreen } from "~/primitive/ui/LoadingScreen";

import { Effect } from "effect";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createSerakkiRouterFx } from "~/application-shell/fx/createSerakkiRouterFx";
import { resolveRouteViewTransitionTypesFx } from "~/application-shell/fx/resolveRouteViewTransitionTypesFx";
import { createTestRendererRuntime } from "~test/support/createTestRendererRuntime";

const originalUrl = window.location.href;
const runtimes: Array<ReturnType<typeof createTestRendererRuntime>["rendererRuntime"]> = [];

const createRouter = () => {
	const { rendererRuntime } = createTestRendererRuntime({
		createResourceFx: () => Effect.never,
	});
	runtimes.push(rendererRuntime);
	return Effect.runSync(
		createSerakkiRouterFx({
			routeTree,
			pendingComponent: LoadingScreen,
			rendererRuntime,
			retainAppRoutes: true,
			resolveViewTransitionTypesFx: resolveRouteViewTransitionTypesFx,
		}),
	);
};

afterEach(async () => {
	for (const runtime of runtimes.splice(0)) await runtime.dispose();
	vi.restoreAllMocks();
	window.history.replaceState(null, "", originalUrl);
});

describe("createSerakkiRouterFx", () => {
	it("retains the presented menu through a slow product loader instead of publishing the default spinner", async () => {
		window.history.replaceState(null, "", "/about");
		const router = createRouter();
		router.update({
			context: {
				...router.options.context,
				documentActivationFx: Effect.succeed({
					rendererRuntime: router.options.context.rendererRuntime,
				}),
			},
		});
		const target = Promise.withResolvers<void>();
		const route = router.routesById["/_app/_launcher/games"];
		const originalLoader = route.options.loader;
		let loads = 0;
		route.options.loader = async () => {
			loads += 1;
			await target.promise;
		};
		await router.load();
		expect(router.state.matches.at(-1)?.routeId).toBe("/_app/_launcher/about");
		const navigation = router.navigate({
			to: "/games",
		});
		try {
			await vi.waitFor(() => expect(loads).toBeGreaterThan(0));
			await new Promise((resolve) => setTimeout(resolve, 1_100));
			expect(router.state.status).toBe("pending");
			expect(router.state.matches.at(-1)?.routeId).toBe("/_app/_launcher/about");
		} finally {
			target.resolve();
			await navigation;
			route.options.loader = originalLoader;
		}
		expect(router.state.matches.at(-1)?.routeId).toBe("/_app/_launcher/games");
	});
});
