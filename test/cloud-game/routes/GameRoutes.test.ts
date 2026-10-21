import { createMemoryHistory, Outlet } from "@tanstack/react-router";
import { expect, it, vi } from "vitest";
import { getRouter } from "../../../src/router";

vi.mock("~/site-playground/config/websitePlayground", () => ({
	websitePlayground: {},
}));
vi.mock("~/site-playground/fn/readWebsiteImageSourceFn", () => ({
	readWebsiteImageSourceFn: () => "",
}));
vi.mock("~/site-playground/fn/readWebsiteResourceUrlFn", () => ({
	readWebsiteResourceUrlFn: () => "",
}));
vi.mock("~/site-shell/ui/SiteShell", () => ({
	SiteShell: () => null,
}));
vi.mock("~/site-home/ui/Home", () => ({
	Home: () => null,
}));
vi.mock("~/registration/ui/Registration", () => ({
	Registration: () => null,
}));

it("preserves exact native parent identities through deep entry, reload and typed child navigation", async () => {
	for (const packageId of [
		"project.with.dot",
		"unpaired\ud800",
	]) {
		const router = getRouter();
		router.routesById["/my"].options.beforeLoad = undefined;
		router.routesById["/my"].update({
			component: Outlet,
		});
		router.routesById["/my/game/$packageId"].options.beforeLoad = undefined;
		router.update({
			context: router.options.context,
			history: createMemoryHistory({
				initialEntries: [
					"/",
				],
			}),
		});
		const entry = router.buildLocation({
			to: "/my/game/$packageId/settings",
			params: {
				packageId,
			},
		});
		expect(entry.pathname).not.toContain(".");
		router.update({
			context: router.options.context,
			history: createMemoryHistory({
				initialEntries: [
					entry.href,
				],
			}),
		});
		await router.load();
		expect(
			router.state.matches.find((match) => match.routeId === "/my/game/$packageId")?.params
				.packageId,
		).toBe(packageId);
		const reload = router.buildLocation({
			to: "/my/game/$packageId/settings",
			params: {
				packageId,
			},
			search: {},
		});
		router.update({
			context: router.options.context,
			history: createMemoryHistory({
				initialEntries: [
					reload.href,
				],
			}),
		});
		await router.load();
		expect(
			router.state.matches.find((match) => match.routeId === "/my/game/$packageId")?.params
				.packageId,
		).toBe(packageId);
		const board = router.buildLocation({
			to: "/my/game/$packageId/board",
			params: {
				packageId,
			},
			search: {},
		});
		expect(board.pathname).not.toContain(".");
		router.update({
			context: router.options.context,
			history: createMemoryHistory({
				initialEntries: [
					board.href,
				],
			}),
		});
		await router.load();
		expect(
			router.state.matches.find((match) => match.routeId === "/my/game/$packageId")?.params
				.packageId,
		).toBe(packageId);
	}
});
