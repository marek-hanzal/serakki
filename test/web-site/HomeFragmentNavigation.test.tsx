// @vitest-environment jsdom
import {
	createMemoryHistory,
	createRootRoute,
	createRouter,
	RouterProvider,
} from "@tanstack/react-router";
import { act, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { HomePage } from "~/site-home/ui/HomePage";

vi.mock("@tanstack/react-start", () => ({
	Hydrate: ({ children }: { readonly children: ReactNode }) => children,
}));
vi.mock("@tanstack/react-start/hydration", () => ({
	media: () => undefined,
}));
vi.mock("~/site-shell/ui/SiteShell", () => ({
	SiteShell: ({ children }: { readonly children: ReactNode }) => children,
}));
vi.mock("~/site-home/ui/DesktopHome", () => ({
	DesktopHome: () => (
		<>
			<section id="game" />
			<section id="editor" />
		</>
	),
}));
vi.mock("~/site-home/ui/MobileHome", () => ({
	MobileHome: () => (
		<>
			<section id="mobile-game" />
			<section id="mobile-editor" />
		</>
	),
}));

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);

it("scrolls mobile sections from the actual Home route's hash, including router navigation and back", async () => {
	let mobile = true;
	vi.stubGlobal("matchMedia", (query: string) => ({
		matches: query.includes("max-width") ? mobile : !mobile,
		addEventListener: vi.fn(),
		removeEventListener: vi.fn(),
	}));
	const scrolled: string[] = [];
	const originalScroll = Object.getOwnPropertyDescriptor(HTMLElement.prototype, "scrollIntoView");
	Object.defineProperty(HTMLElement.prototype, "scrollIntoView", {
		configurable: true,
		value: function (this: HTMLElement) {
			// Router also scrolls native desktop anchors; this proof owns mobile remapping.
			if (this.id.startsWith("mobile-")) scrolled.push(this.id);
		},
	});
	const history = createMemoryHistory({
		initialEntries: [
			"/#game",
		],
	});
	const routeTree = createRootRoute({
		component: HomePage,
	});
	const router = createRouter({
		routeTree,
		history,
	});
	const container = document.createElement("div");
	document.body.append(container);
	const root = createRoot(container);
	try {
		expect(window.location.hash).toBe("");
		await router.load();
		await act(async () => root.render(<RouterProvider router={router} />));
		expect(scrolled).toEqual([
			"mobile-game",
		]);
		let navigation: Promise<void> | undefined;
		await act(async () => {
			navigation = router.navigate({
				hash: "editor",
			});
		});
		await navigation;
		expect(scrolled).toEqual([
			"mobile-game",
			"mobile-editor",
		]);
		await act(async () => {
			history.back();
			await Promise.resolve();
		});
		await vi.waitFor(() =>
			expect(scrolled).toEqual([
				"mobile-game",
				"mobile-editor",
				"mobile-game",
			]),
		);
		mobile = false;
		await act(async () => {
			navigation = router.navigate({
				hash: "editor",
			});
		});
		await navigation;
		expect(scrolled).toEqual([
			"mobile-game",
			"mobile-editor",
			"mobile-game",
		]);
		expect(window.location.hash).toBe("");
	} finally {
		await act(async () => root.unmount());
		router.history.destroy();
		container.remove();
		if (originalScroll === undefined)
			Reflect.deleteProperty(HTMLElement.prototype, "scrollIntoView");
		else Object.defineProperty(HTMLElement.prototype, "scrollIntoView", originalScroll);
	}
});
