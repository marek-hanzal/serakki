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
import { afterEach, expect, it, vi } from "vitest";

import { About } from "~/launcher/ui/About";

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);
const cleanups: Array<() => Promise<void>> = [];
afterEach(async () => {
	for (const cleanupFn of cleanups.splice(0).reverse()) await cleanupFn();
	vi.restoreAllMocks();
});

const mountFn = async ({
	beforeMenuLoadFn = () => Promise.resolve(),
	beforeSettingsLoadFn = () => Promise.resolve(),
}: {
	readonly beforeMenuLoadFn?: () => Promise<void>;
	readonly beforeSettingsLoadFn?: () => Promise<void>;
} = {}) => {
	const listener = vi.spyOn(window, "addEventListener");
	const rootRoute = createRootRoute({
		component: Outlet,
	});
	const desktop = createRoute({
		getParentRoute: () => rootRoute,
		path: "desktop",
	});
	const launcher = createRoute({
		getParentRoute: () => desktop,
		id: "_launcher",
	});
	const about = createRoute({
		getParentRoute: () => launcher,
		path: "about",
		component: About,
	});
	const menu = createRoute({
		getParentRoute: () => launcher,
		path: "main-menu",
		beforeLoad: beforeMenuLoadFn,
		component: () => <div data-ui="TestMenu" />,
	});
	const settings = createRoute({
		getParentRoute: () => launcher,
		path: "settings",
		beforeLoad: beforeSettingsLoadFn,
		component: () => <div data-ui="TestSettings" />,
	});
	const router = createRouter({
		routeTree: rootRoute.addChildren([
			desktop.addChildren([
				launcher.addChildren([
					about,
					menu,
					settings,
				]),
			]),
		]),
		history: createMemoryHistory({
			initialEntries: [
				"/desktop/about",
			],
		}),
		defaultPendingMs: 60_000,
		defaultPendingMinMs: 0,
	});
	const navigateFn = router.navigate;
	const navigation = vi.spyOn(router, "navigate");
	const host = document.createElement("div");
	document.body.append(host);
	const root = createRoot(host);
	cleanups.push(async () => {
		await act(async () => root.unmount());
		host.remove();
		router.history.destroy();
	});
	await router.load();
	await act(async () => root.render(<RouterProvider router={router} />));
	const backFn = () => {
		const button = host.querySelector<HTMLButtonElement>('[data-action="go back"]');
		if (!button) throw new Error("Missing About Back.");
		return button;
	};
	const retainedEscape = listener.mock.calls.findLast(([event]) => event === "keydown")?.[1];
	if (typeof retainedEscape !== "function") throw new Error("Missing About Escape listener.");
	return {
		host,
		router,
		navigateFn,
		navigation,
		backFn,
		retainedEscape,
	};
};
const escapeFn = () =>
	new KeyboardEvent("keydown", {
		key: "Escape",
		cancelable: true,
	});

it("retires retained About Escape callbacks after departure and another About visit", async () => {
	const f = await mountFn();
	await act(async () =>
		f.navigateFn({
			to: "/desktop/main-menu",
		}),
	);
	await act(async () => f.retainedEscape(escapeFn()));
	expect(f.navigation).not.toHaveBeenCalled();
	await act(async () =>
		f.navigateFn({
			to: "/desktop/about",
		}),
	);
	await act(async () => f.retainedEscape(escapeFn()));
	expect(f.navigation).not.toHaveBeenCalled();
	expect(f.backFn().disabled).toBe(false);
});

it("holds one Back admission across same-tick Escape and the real target loader", async () => {
	const gate = Promise.withResolvers<void>();
	const loadFn = vi.fn(() => gate.promise);
	const f = await mountFn({
		beforeMenuLoadFn: loadFn,
	});
	try {
		await act(async () => {
			f.backFn().click();
			window.dispatchEvent(escapeFn());
			f.backFn().click();
		});
		await vi.waitFor(() => expect(loadFn).toHaveBeenCalledOnce());
		expect(f.navigation).toHaveBeenCalledOnce();
		expect(f.backFn().disabled).toBe(true);
		await act(async () => window.dispatchEvent(escapeFn()));
		expect(f.navigation).toHaveBeenCalledOnce();
	} finally {
		await act(async () => gate.resolve());
	}
	await vi.waitFor(() => expect(f.host.querySelector('[data-ui="TestMenu"]')).not.toBeNull());
	await act(async () => f.retainedEscape(escapeFn()));
	expect(f.navigation).toHaveBeenCalledOnce();
});

it("does not replace a sibling navigation while About remains mounted during its loader", async () => {
	const gate = Promise.withResolvers<void>();
	const loadFn = vi.fn(() => gate.promise);
	const f = await mountFn({
		beforeSettingsLoadFn: loadFn,
	});
	let departure: Promise<void> | undefined;
	try {
		await act(async () => {
			departure = f.navigateFn({
				to: "/desktop/settings",
			});
		});
		await vi.waitFor(() => expect(loadFn).toHaveBeenCalledOnce());
		expect(f.host.querySelector('[data-ui="About"]')).not.toBeNull();
		await act(async () => f.retainedEscape(escapeFn()));
		expect(f.navigation).not.toHaveBeenCalled();
	} finally {
		await act(async () => {
			gate.resolve();
			await departure;
		});
	}
	expect(f.router.state.location.pathname).toBe("/desktop/settings");
});

it("settles superseded Back without publishing its error while About is still waiting for another target", async () => {
	const target = Promise.withResolvers<void>();
	const command = Promise.withResolvers<void>();
	const loadFn = vi.fn(() => target.promise);
	const f = await mountFn({
		beforeSettingsLoadFn: loadFn,
	});
	f.navigation.mockReturnValueOnce(command.promise);
	await act(async () => f.backFn().click());
	let departure: Promise<void> | undefined;
	try {
		await act(async () => {
			departure = f.navigateFn({
				to: "/desktop/settings",
			});
		});
		await vi.waitFor(() => expect(loadFn).toHaveBeenCalledOnce());
		await act(async () => command.reject(new Error("Superseded Back failure")));
		expect(f.host.querySelector('[data-ui="About"]')).not.toBeNull();
		expect(f.host.textContent).not.toContain("Superseded Back failure");
		expect(f.backFn().disabled).toBe(true);
	} finally {
		command.resolve();
		await act(async () => {
			target.resolve();
			await departure;
		});
	}
});

it("settles a retired visit without copying its failure into a successor and allows a current rejection to retry", async () => {
	const f = await mountFn();
	const gate = Promise.withResolvers<void>();
	f.navigation.mockReturnValueOnce(gate.promise);
	await act(async () => f.backFn().click());
	await act(async () =>
		f.navigateFn({
			to: "/desktop/settings",
		}),
	);
	await act(async () =>
		f.navigateFn({
			to: "/desktop/about",
		}),
	);
	await act(async () => gate.reject(new Error("Obsolete About failure")));
	expect(f.host.querySelector('[data-ui="AboutNavigationError"]')).toBeNull();
	expect(f.backFn().disabled).toBe(false);
	f.navigation.mockRejectedValueOnce(new Error("Current navigation rejected"));
	await act(async () => f.backFn().click());
	expect(f.host.textContent).toContain("Current navigation rejected");
	expect(f.backFn().disabled).toBe(false);
	f.navigation.mockResolvedValueOnce(undefined);
	await act(async () => f.backFn().click());
	expect(f.host.textContent).not.toContain("Current navigation rejected");
	expect(f.backFn().disabled).toBe(false);
});
