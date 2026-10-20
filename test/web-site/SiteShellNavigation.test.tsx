// @vitest-environment jsdom
import {
	createMemoryHistory,
	createRootRoute,
	createRoute,
	createRouter,
	Outlet,
	RouterProvider,
} from "@tanstack/react-router";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { HomePage } from "~/site-home/ui/HomePage";

vi.mock("~/site-home/ui/Home", () => ({
	Home: () => <section data-ui="Home" />,
}));
vi.mock("~/site-playground/fn/readWebsiteImageSourceFn", () => ({
	readWebsiteImageSourceFn: () => "/artwork.avif",
}));

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);

it("keeps the departing landing composition intact after the URL changes and before account admission", async () => {
	let releaseFn: (() => void) | undefined;
	const admission = new Promise<void>((resolve) => {
		releaseFn = resolve;
	});
	const rootRoute = createRootRoute({
		component: Outlet,
	});
	const home = createRoute({
		getParentRoute: () => rootRoute,
		path: "/",
		component: HomePage,
	});
	const register = createRoute({
		getParentRoute: () => rootRoute,
		path: "/register",
		beforeLoad: () => admission,
		component: () => <section data-ui="Account" />,
	});
	const router = createRouter({
		routeTree: rootRoute.addChildren([
			home,
			register,
		]),
		history: createMemoryHistory({
			initialEntries: [
				"/",
			],
		}),
	});
	const container = document.createElement("div");
	document.body.append(container);
	const root = createRoot(container);
	try {
		await router.load();
		await act(async () => root.render(<RouterProvider router={router} />));
		const main = container.querySelector('[data-ui="SiteMain"]');
		const landing = container.querySelector('[data-ui="Home"]');
		const about = container.querySelector('[data-ui="About"]');
		expect(main?.getAttribute("data-ui-document")).toBe("false");
		let navigation: Promise<void> | undefined;
		await act(async () => {
			navigation = router.navigate({
				to: "/register",
			});
		});
		expect(router.state.location.pathname).toBe("/register");
		expect(container.querySelector('[data-ui="Home"]')).toBe(landing);
		expect(main?.getAttribute("data-ui-document")).toBe("false");
		expect(container.querySelector('[data-ui="About"]')).toBe(about);
		await act(async () => releaseFn?.());
		await navigation;
		expect(container.querySelector('[data-ui="Account"]')).not.toBeNull();
	} finally {
		releaseFn?.();
		await act(async () => root.unmount());
		router.history.destroy();
		container.remove();
	}
});
