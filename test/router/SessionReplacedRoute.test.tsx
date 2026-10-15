// @vitest-environment jsdom
import {
	createMemoryHistory,
	createRootRoute,
	createRouter,
	RouterProvider,
} from "@tanstack/react-router";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { Route } from "~/@routes/session-replaced";

it("reclaims the replaced session through a new document rather than its retired SPA runtime", async () => {
	Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);
	const router = createRouter({
		routeTree: createRootRoute({
			component: Route.options.component,
		}),
		history: createMemoryHistory(),
	});
	const navigateFn = vi.spyOn(router, "navigate").mockResolvedValue(undefined);
	const container = document.createElement("div");
	const root = createRoot(container);
	try {
		await router.load();
		await act(async () => root.render(<RouterProvider router={router} />));
		const continueButton = container.querySelector<HTMLButtonElement>(
			'[data-ui="SessionReplacedPage"] button',
		);
		if (continueButton === null) throw new Error("Missing terminal-session action.");
		await act(async () => continueButton.click());
		expect(navigateFn).toHaveBeenCalledExactlyOnceWith({
			to: "/desktop",
			reloadDocument: true,
		});
	} finally {
		await act(async () => root.unmount());
		router.history.destroy();
	}
});
