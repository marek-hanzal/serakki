// @vitest-environment jsdom

import {
	createMemoryHistory,
	createRootRoute,
	createRouter,
	RouterProvider,
} from "@tanstack/react-router";
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Route as AboutRouteDefinition } from "~/@routes/desktop/_launcher/about";

const AboutScene = AboutRouteDefinition.options.component;
if (AboutScene === undefined) throw new Error("About route component is missing.");

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);

const portraitState = vi.hoisted(
	(): {
		urls: string[];
	} => ({
		urls: [],
	}),
);

vi.mock("~/launcher/atom/AboutPortraitImagesAtom", async () => {
	const [Atom, AsyncResult] = await Promise.all([
		import("effect/reactivity/Atom"),
		import("effect/reactivity/AsyncResult"),
	]);
	return {
		AboutPortraitImagesAtom: Atom.make(() => AsyncResult.success(portraitState.urls)),
	};
});

const roots: Array<ReturnType<typeof createRoot>> = [];

beforeEach(() => {
	portraitState.urls = [];
});

afterEach(async () => {
	await act(async () => {
		for (const root of roots.splice(0)) root.unmount();
	});
	vi.restoreAllMocks();
	document.body.replaceChildren();
});

describe("About", () => {
	it("enables the portrait easter egg only when package avatars resolve", async () => {
		portraitState.urls = [
			"avatar:only",
		];
		const rootRoute = createRootRoute({
			component: AboutScene,
		});
		const router = createRouter({
			routeTree: rootRoute,
			history: createMemoryHistory({
				initialEntries: [
					"/desktop/about",
				],
			}),
		});
		await router.load();
		const container = document.createElement("div");
		document.body.append(container);
		const root = createRoot(container);
		roots.push(root);
		await act(async () => {
			root.render(
				createElement(RouterProvider, {
					router,
				}),
			);
		});

		expect(container.querySelector('[data-ui="AboutEasterEgg"]')).not.toBeNull();
		expect(container.querySelector('[data-ui="AboutJumpscare"]')).not.toBeNull();
		expect(
			Array.from(container.querySelectorAll<HTMLImageElement>("img")).some((image) =>
				image.src.includes("avatar:only"),
			),
		).toBe(true);
	});
});
