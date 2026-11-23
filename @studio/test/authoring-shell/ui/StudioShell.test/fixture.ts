import { RegistryContext, scheduleTask } from "@effect/atom-react";
import {
	createMemoryHistory,
	createRootRoute,
	createRoute,
	createRouter,
	Outlet,
	RouterProvider,
} from "@tanstack/react-router";
import { Effect } from "effect";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { StudioUnsavedChangesOwnerAtom } from "~studio/authoring-session/atom/StudioUnsavedChangesOwnerAtom";
import { createStudioUnsavedChangesOwnerFx } from "~studio/authoring-session/fx/createStudioUnsavedChangesOwnerFx";
import { StudioHistoryBackButton } from "~studio/authoring-shell/ui/StudioHistoryBackButton";
import { StudioHostNavigationContext } from "~studio/authoring-shell/ui/StudioHostNavigationContext";
import { StudioShell } from "~studio/authoring-shell/ui/StudioShell";
import { useStudioShellExit } from "~studio/authoring-shell/ui/useStudioShellExit";

const roots: Array<ReturnType<typeof createRoot>> = [];
const registries: Array<AtomRegistry.AtomRegistry> = [];

/** Unmounts every rendered Shell router and disposes its Atom registry. */
export const unmountRoutersFn = async () => {
	await act(async () => {
		for (const root of roots.splice(0)) root.unmount();
	});
	for (const registry of registries.splice(0)) registry.dispose();
};

export const gate = () => {
	let resolve: () => void = () => undefined;
	const promise = new Promise<void>((complete) => {
		resolve = complete;
	});
	return {
		promise,
		resolve,
	};
};

const OuterBackProbe = () => {
	const exit = useStudioShellExit();
	return createElement(StudioHistoryBackButton, {
		"data-ui": "OuterBackProbe",
		to: ".",
		disabled: exit.disabled,
		onFallbackFn: exit.exitFn,
	});
};

export const createTestRouter = ({
	outsideLoaderFn,
}: {
	readonly outsideLoaderFn?: () => Promise<void>;
}) => {
	const rootRoute = createRootRoute();
	const rootRouteApp = createRoute({
		getParentRoute: () => rootRoute,
		id: "_app",
	});
	const studioRoute = createRoute({
		getParentRoute: () => rootRouteApp,
		path: "/studio/$projectId",
		component: () =>
			createElement(
				StudioShell,
				null,
				createElement(
					"div",
					null,
					createElement(OuterBackProbe),
					createElement(Outlet),
				),
			),
	});
	const route = (path: "artwork" | "build" | "project") =>
		createRoute({
			getParentRoute: () => studioRoute,
			path,
			component: () => createElement("p", null, path),
		});
	return createRouter({
		routeTree: rootRoute.addChildren([
			rootRouteApp.addChildren([
				createRoute({
					getParentRoute: () => rootRoute,
					path: "/outside",
					loader: outsideLoaderFn,
					component: () => createElement("p", null, "Outside"),
				}),
				createRoute({
					getParentRoute: () => rootRoute,
					path: "/projects",
					component: () => createElement("p", null, "Your games"),
				}),
				studioRoute.addChildren([
					route("artwork"),
					route("build"),
					route("project"),
				]),
			]),
		]),
		history: createMemoryHistory({
			initialEntries: [
				"/studio/studio-test/build",
			],
		}),
		defaultPendingMs: 60_000,
	});
};

export const renderRouter = async (router: ReturnType<typeof createTestRouter>) => {
	await router.load();
	const registry = AtomRegistry.make({
		scheduleTask,
	});
	const owner = Effect.runSync(createStudioUnsavedChangesOwnerFx());
	registry.set(StudioUnsavedChangesOwnerAtom, owner);
	registries.push(registry);
	const container = document.createElement("div");
	document.body.append(container);
	const root = createRoot(container);
	roots.push(root);
	await act(async () => {
		root.render(
			createElement(
				RegistryContext.Provider,
				{
					value: registry,
				},
				createElement(
					StudioHostNavigationContext,
					{
						value: {
							leaveFn: () =>
								router.navigate({
									to: "/projects",
								}),
						},
					},
					createElement(RouterProvider, {
						router,
					}),
				),
			),
		);
	});
	return {
		container,
	};
};
