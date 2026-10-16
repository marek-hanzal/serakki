// @vitest-environment jsdom
import {
	createMemoryHistory,
	createRootRouteWithContext,
	createRoute,
	createRouter,
	Outlet,
	RouterProvider,
} from "@tanstack/react-router";
import { act, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { Route as HomeRoute } from "~/@routes/index";
import { Effect } from "effect";
import type { RootContext } from "~/application-shell/context/RootContext";
import { createTestRootContextFn } from "~test/application-shell/fn/createTestRootContextFn";
import { createTestRendererRuntime } from "~test/support/createTestRendererRuntime";

const pending = vi.hoisted(() => {
	let releaseFn: (() => void) | undefined;
	let releaseMobileFn: (() => void) | undefined;
	return {
		ready: new Promise<void>((resolve) => {
			releaseFn = resolve;
		}),
		releaseFn: () => releaseFn?.(),
		mobileReady: new Promise<void>((resolve) => {
			releaseMobileFn = resolve;
		}),
		releaseMobileFn: () => releaseMobileFn?.(),
	};
});
vi.mock("~/site-home/ui/DesktopHome", async () => {
	await pending.ready;
	return {
		DesktopHome: () => <section data-ui="DesktopHome">Ready landing</section>,
	};
});
vi.mock("~/site-home/ui/MobileHome", async () => {
	await pending.mobileReady;
	return {
		MobileHome: () => <section data-ui="MobileHome">Ready mobile landing</section>,
	};
});
vi.mock("~/site-shell/ui/SiteShell", () => ({
	SiteShell: ({ children }: { readonly children: ReactNode }) => children,
}));

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);

it("retains the departing page until its viewport composition has loaded, including a cached return after resizing", async () => {
	let desktop = true;
	const originalStart = Object.getOwnPropertyDescriptor(document, "startViewTransition");
	const startViewTransitionFn = vi.fn((updateFn: () => Promise<void>) => ({
		updateCallbackDone: updateFn(),
	}));
	Object.defineProperty(document, "startViewTransition", {
		configurable: true,
		value: startViewTransitionFn,
	});
	vi.stubGlobal("matchMedia", (query: string) => ({
		matches: query.includes("min-width") ? desktop : !desktop,
		addEventListener: vi.fn(),
		removeEventListener: vi.fn(),
	}));
	const runtime = createTestRendererRuntime({
		createResourceFx: () => Effect.never,
	});
	const context = createTestRootContextFn(runtime);
	const rootRoute = createRootRouteWithContext<RootContext>()({
		component: Outlet,
	});
	const source = createRoute({
		getParentRoute: () => rootRoute,
		path: "/login",
		component: () => <input defaultValue="Unsent draft" />,
	});
	const home = createRoute({
		getParentRoute: () => rootRoute,
		path: "/",
		beforeLoad: HomeRoute.options.beforeLoad,
		component: HomeRoute.options.component,
	});
	const router = createRouter({
		context,
		defaultViewTransition: true,
		routeTree: rootRoute.addChildren([
			source,
			home,
		]),
		history: createMemoryHistory({
			initialEntries: [
				"/login",
			],
		}),
	});
	const container = document.createElement("div");
	document.body.append(container);
	const root = createRoot(container);
	try {
		await router.load();
		await act(async () => root.render(<RouterProvider router={router} />));
		const input = container.querySelector("input");
		expect(input).not.toBeNull();
		startViewTransitionFn.mockClear();
		let navigation: Promise<void> | undefined;
		await act(async () => {
			navigation = router.navigate({
				to: "/",
			});
		});
		expect(container.querySelector("input")).toBe(input);
		expect(container.querySelector('[data-ui="Home"]')).toBeNull();
		expect(startViewTransitionFn).not.toHaveBeenCalled();
		await act(async () => {
			pending.releaseFn();
		});
		await navigation;
		expect(container.querySelector("input")).toBeNull();
		expect(container.textContent).toBe("Ready landing");
		expect(startViewTransitionFn).toHaveBeenCalledOnce();
		await act(async () => {
			navigation = router.navigate({
				to: "/login",
			});
		});
		await navigation;
		desktop = false;
		startViewTransitionFn.mockClear();
		await act(async () => {
			navigation = router.navigate({
				to: "/",
			});
		});
		expect(container.querySelector("input")).not.toBeNull();
		expect(startViewTransitionFn).not.toHaveBeenCalled();
		await act(async () => {
			pending.releaseMobileFn();
		});
		await navigation;
		expect(container.textContent).toBe("Ready mobile landing");
		expect(startViewTransitionFn).toHaveBeenCalledOnce();
	} finally {
		pending.releaseFn();
		pending.releaseMobileFn();
		await act(async () => root.unmount());
		router.history.destroy();
		container.remove();
		vi.unstubAllGlobals();
		if (originalStart) Object.defineProperty(document, "startViewTransition", originalStart);
		else Reflect.deleteProperty(document, "startViewTransition");
		await Effect.runPromise(context.documentRetirementFx);
		await runtime.rendererRuntime.dispose();
	}
});
