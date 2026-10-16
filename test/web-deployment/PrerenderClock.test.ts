import {
	createMemoryHistory,
	createRootRoute,
	createRoute,
	createRouter,
} from "@tanstack/react-router";
import { attachRouterServerSsrUtils } from "@tanstack/react-router/ssr/server";
import { afterEach, expect, it, vi } from "vitest";

afterEach(() => vi.restoreAllMocks());

const dehydrateFn = async (clock: number, isPrerendering: boolean) => {
	vi.spyOn(Date, "now").mockReturnValue(clock);
	const root = createRootRoute({});
	const page = createRoute({
		getParentRoute: () => root,
		path: "/",
		loader: () => ({
			publishedAt: 1_700_000_000_000,
		}),
	});
	const router = createRouter({
		routeTree: root.addChildren([
			page,
		]),
		history: createMemoryHistory({
			initialEntries: [
				"/",
			],
		}),
		isServer: true,
		isPrerendering,
	});
	attachRouterServerSsrUtils({
		router,
		manifest: undefined,
	});
	try {
		await router.load();
		if (router.serverSsr === undefined) throw new Error("SSR lifecycle was not attached.");
		await router.serverSsr.dehydrate();
		// The build patch changes only transported freshness, never the live match.
		expect(router.state.matches.every((match) => match.updatedAt === clock)).toBe(true);
		return router.serverSsr
			.takeInitialHydrationScriptTags()
			?.before.map((tag) => tag.children)
			.join("");
	} finally {
		router.serverSsr?.cleanup();
	}
};

it("keeps static hydration identical across build clocks while retaining loader data and live request freshness", async () => {
	const first = await dehydrateFn(1_790_000_000_000, true);
	const second = await dehydrateFn(1_790_000_001_000, true);
	expect(first).toBeDefined();
	expect(first).toBe(second);
	expect(first).toContain("publishedAt:1700000000000");
	expect(first).not.toContain("1790000000000");
	const live = await dehydrateFn(1_790_000_002_000, false);
	expect(live).toContain("1790000002000");
});
