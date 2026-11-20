// @vitest-environment jsdom

import { act, useLayoutEffect } from "react";
import { createRoot } from "react-dom/client";
import {
	createMemoryHistory,
	createRootRoute,
	createRoute,
	createRouter,
	Outlet,
	RouterProvider,
} from "@tanstack/react-router";
import { expect, it, vi } from "vitest";
import { StudioShellNavigationContext } from "~studio/authoring-shell/ui/StudioShellNavigationContext";
import { StudioBoardViewport } from "~studio/studio-board/ui/StudioBoardViewport";
import { StudioEntryProvider } from "~studio/studio-entry/ui/StudioEntryProvider";

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);

it("keeps the live Board mounted through F toggles and retires its shortcut on route departure", async () => {
	let mounts = 0;
	let unmounts = 0;
	let admitted = true;
	const navigation = {
		enabled: true,
		canNavigateFn: () => admitted,
	};
	const Board = () => {
		useLayoutEffect(() => {
			mounts++;
			return () => {
				unmounts++;
			};
		}, []);
		return <canvas />;
	};
	const rootRoute = createRootRoute({
		component: () => (
			<StudioShellNavigationContext value={navigation}>
				<Outlet />
			</StudioShellNavigationContext>
		),
	});
	const rootRouteApp = createRoute({
		getParentRoute: () => rootRoute,
		id: "_app",
	});
	const boardRoute = createRoute({
		getParentRoute: () => rootRouteApp,
		path: "/studio/$projectId/board",
		component: () => (
			<StudioBoardViewport
				projectId="press"
				header={<input data-ui="EditorInput" />}
			>
				<Board />
			</StudioBoardViewport>
		),
	});
	const outsideRoute = createRoute({
		getParentRoute: () => rootRoute,
		path: "/projects",
		component: () => <div>Outside</div>,
	});
	const router = createRouter({
		routeTree: rootRoute.addChildren([
			rootRouteApp.addChildren([
				boardRoute,
				outsideRoute,
			]),
		]),
		history: createMemoryHistory({
			initialEntries: [
				"/studio/press/board",
			],
		}),
	});
	const container = document.createElement("div");
	document.body.append(container);
	const root = createRoot(container);
	const registrations = vi.spyOn(window, "addEventListener");
	const pressFn = (target: Element = document.body, options: KeyboardEventInit = {}) => {
		const event = new KeyboardEvent("keydown", {
			key: "f",
			bubbles: true,
			cancelable: true,
			...options,
		});
		target.dispatchEvent(event);
		return event;
	};
	try {
		await act(async () => {
			root.render(
				<StudioEntryProvider value="/studio/$projectId">
					<RouterProvider router={router} />
				</StudioEntryProvider>,
			);
			await router.load();
		});
		const canvas = container.querySelector("canvas");
		const viewport = container.querySelector<HTMLElement>('[data-ui="StudioBoardViewport"]');
		const input = container.querySelector<HTMLInputElement>("input");
		if (!canvas || !viewport || !input) throw new Error("Board did not mount.");
		const retainedFn = registrations.mock.calls.find(([type]) => type === "keydown")?.[1];
		if (typeof retainedFn !== "function") throw new Error("Missing Board shortcut.");
		await act(async () => {
			expect(pressFn()).toHaveProperty("defaultPrevented", true);
		});
		expect(viewport.dataset.uiFullscreen).toBe("true");
		expect(document.activeElement).toBe(viewport);
		await act(async () => {
			pressFn(document.body, {
				repeat: true,
			});
			pressFn(document.body, {
				ctrlKey: true,
			});
			pressFn(input);
		});
		expect(viewport.dataset.uiFullscreen).toBe("true");
		admitted = false;
		await act(async () => {
			expect(pressFn().defaultPrevented).toBe(false);
		});
		admitted = true;
		await act(async () => {
			pressFn();
		});
		expect(viewport.dataset.uiFullscreen).toBe("false");
		expect(container.querySelector("canvas")).toBe(canvas);
		expect({
			mounts,
			unmounts,
		}).toEqual({
			mounts: 1,
			unmounts: 0,
		});
		await act(async () => {
			await router.navigate({
				to: "/projects",
			});
		});
		expect(unmounts).toBe(1);
		const stale = new KeyboardEvent("keydown", {
			key: "f",
			cancelable: true,
		});
		await act(async () => {
			retainedFn.call(window, stale);
		});
		expect(stale.defaultPrevented).toBe(false);
	} finally {
		await act(async () => root.unmount());
		container.remove();
		registrations.mockRestore();
	}
});
