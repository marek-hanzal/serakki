// @vitest-environment jsdom
import { LoadingScreen } from "~/ui/ui/LoadingScreen";

import { Effect } from "effect";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createSerakkiRouterFx } from "~/application-shell/fx/createSerakkiRouterFx";
import {
	createTestRendererRuntime,
	UnavailableStudioProjectRepository,
} from "~test/support/createTestRendererRuntime";

const originalUrl = window.location.href;
const runtimes: Array<ReturnType<typeof createTestRendererRuntime>["rendererRuntime"]> = [];

const createRouter = () => {
	const { rendererRuntime } = createTestRendererRuntime({
		createResourceFx: () => Effect.never,
		studioProjectRepository: {
			...UnavailableStudioProjectRepository,
			readProjectFx: () => Effect.succeed(null),
		},
	});
	runtimes.push(rendererRuntime);
	return Effect.runSync(
		createSerakkiRouterFx({
			pendingComponent: LoadingScreen,
			rendererRuntime,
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
		window.history.replaceState(null, "", "/desktop/about");
		const router = createRouter();
		router.update({
			context: {
				...router.options.context,
				desktopActivationFx: Effect.succeed({
					rendererRuntime: router.options.context.rendererRuntime,
				}),
			},
		});
		const target = Promise.withResolvers<void>();
		const route = router.routesById["/desktop/_launcher/games"];
		if (typeof route.options.loader !== "function") throw new Error("Games loader is missing.");
		const originalLoader = route.options.loader;
		let loads = 0;
		route.options.loader = async () => {
			loads += 1;
			await target.promise;
		};
		await router.load();
		expect(router.state.matches.at(-1)?.routeId).toBe("/desktop/_launcher/about");
		const navigation = router.navigate({
			to: "/desktop/games",
		});
		try {
			await vi.waitFor(() => expect(loads).toBeGreaterThan(0));
			await new Promise((resolve) => setTimeout(resolve, 1_100));
			expect(router.state.status).toBe("pending");
			expect(router.state.matches.at(-1)?.routeId).toBe("/desktop/_launcher/about");
		} finally {
			target.resolve();
			await navigation;
			route.options.loader = originalLoader;
		}
		expect(router.state.matches.at(-1)?.routeId).toBe("/desktop/_launcher/games");
	});

	it.each([
		"/studio-demo/",
		"/%73tudio-demo/",
	])("keeps tool navigation inside the physical demo entry %s", async (entryPath) => {
		window.history.replaceState(null, "", entryPath);
		const entryUrl = window.location.href;
		const router = createRouter();
		router.update({
			context: {
				...router.options.context,
				studioDemoActivationFx: Effect.succeed({
					demoProjectId: "project",
					rendererRuntime: router.options.context.rendererRuntime,
				}),
			},
		});
		await router.load();
		expect(router.state.location.pathname).toBe("/studio-demo/studio/project/items/list");
		await router.navigate({
			to: "/studio-demo/studio/$projectId/images",
			params: {
				projectId: "project",
			},
		});
		expect(router.state.location.pathname).toBe("/studio-demo/studio/project/images");
		expect(window.location.href).toBe(entryUrl);
	});
});
