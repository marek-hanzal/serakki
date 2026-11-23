import { act } from "react";
import { createRoot } from "react-dom/client";
import {
	createMemoryHistory,
	createRootRouteWithContext,
	createRoute,
	createRouter,
	Outlet,
	RouterProvider,
} from "@tanstack/react-router";
import { Effect, Exit, Scope } from "effect";
import { afterEach, vi } from "vitest";
import type { RootContext } from "~/routing/context/RootContext";
import { RendererRuntime } from "~/renderer/service/RendererRuntime";
import { StudioHostNavigationContext } from "~studio/authoring-shell/ui/StudioHostNavigationContext";
import type { StudioHostNavigation } from "~studio/authoring-shell/type/StudioHostNavigation";
import { StudioProjectRoute } from "~studio/authoring-shell/ui/StudioProjectRoute";
import { createTestRootContextFn } from "~test/routing/fn/createTestRootContextFn";

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);
let cleanupFn: (() => Promise<void>) | undefined;
afterEach(async () => {
	await cleanupFn?.();
	cleanupFn = undefined;
	vi.restoreAllMocks();
});

export const renderFn = async ({
	leaveFn,
}: {
	readonly leaveFn: StudioHostNavigation["leaveFn"];
}) => {
	const rootRoute = createRootRouteWithContext<RootContext>()({
		component: Outlet,
	});
	const rootRouteApp = createRoute({
		getParentRoute: () => rootRoute,
		id: "_app",
	});
	const loadError = new Error("The project could not be read.");
	const projectRoute = createRoute({
		getParentRoute: () => rootRouteApp,
		path: "/studio/$projectId",
		loader: () => {
			throw loadError;
		},
		errorComponent: StudioProjectRoute.errorComponent,
	});
	const gamesRoute = createRoute({
		getParentRoute: () => rootRoute,
		path: "/projects",
		component: () => <p>Catalog</p>,
	});
	const context = createTestRootContextFn({
		rendererRuntime: RendererRuntime,
	});
	const router = createRouter({
		routeTree: rootRoute.addChildren([
			rootRouteApp.addChildren([
				projectRoute,
				gamesRoute,
			]),
		]),
		context,
		isServer: false,
		history: createMemoryHistory({
			initialEntries: [
				"/studio/missing-a",
			],
		}),
	});
	await router.load();
	const container = document.createElement("div");
	document.body.append(container);
	const root = createRoot(container, {
		onCaughtError: (error) => {
			if (error !== loadError) throw error;
		},
	});
	await act(async () =>
		root.render(
			<StudioHostNavigationContext
				value={{
					leaveFn,
				}}
			>
				<RouterProvider router={router} />
			</StudioHostNavigationContext>,
		),
	);
	cleanupFn = async () => {
		await act(async () => root.unmount());
		await Effect.runPromise(Scope.close(context.documentScope, Exit.void));
		container.remove();
	};
	const readButtonFn = () => {
		const button = container.querySelector<HTMLButtonElement>(
			'[data-ui="StudioProjectErrorPage"] button',
		);
		if (button === null) throw new Error("Recovery Back button is missing.");
		return button;
	};
	readButtonFn();
	return {
		readButtonFn,
	};
};
