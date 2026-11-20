import { IdKeySchema } from "~/game-value/schema/IdKeySchema";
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
import { useStudioUnsavedChangesRegistration } from "~studio/authoring-session/ui/useStudioUnsavedChangesRegistration";
import { StudioHistoryBackButton } from "~studio/authoring-shell/ui/StudioHistoryBackButton";
import { StudioHostNavigationProvider } from "~studio/authoring-shell/ui/StudioHostNavigationProvider";
import { StudioShell } from "~studio/authoring-shell/ui/StudioShell";
import { useStudioActiveWorkspace } from "~studio/authoring-shell/ui/useStudioActiveWorkspace";
import { useStudioShellExit } from "~studio/authoring-shell/ui/useStudioShellExit";
import { StudioEntryProvider } from "~studio/studio-entry/ui/StudioEntryProvider";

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

const DirtyDraft = () => {
	useStudioUnsavedChangesRegistration({
		discardFn: () => undefined,
		id: "test-draft",
		isDirtyFn: () => true,
		isValidFn: () => true,
		route: {
			paths: [
				"./items/$itemUid/form/$sectionId",
			],
			params: {
				projectId: "studio-test",
				itemUid: 903,
			},
		},
		saveFn: async () => true,
	});
	return createElement("p", {
		"data-ui": "DirtyDraftProbe",
	});
};

const ActiveWorkspaceProbe = () =>
	createElement(
		"output",
		{
			"data-ui": "ActiveWorkspaceProbe",
		},
		useStudioActiveWorkspace("studio-test").activeWorkspace,
	);

const OuterBackProbe = () => {
	const exit = useStudioShellExit();
	return createElement(StudioHistoryBackButton, {
		"data-ui": "OuterBackProbe",
		to: ".",
		disabled: exit.disabled,
		onFallbackFn: exit.backFn,
	});
};

export const createTestRouter = ({
	dirty = false,
	outsideLoaderFn,
}: {
	readonly dirty?: boolean;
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
					createElement(ActiveWorkspaceProbe),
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
	const itemRoute = createRoute({
		getParentRoute: () => studioRoute,
		path: "items/$itemUid/form/$sectionId",
		params: {
			parse: (params) => ({
				...params,
				itemUid: IdKeySchema.parse(params.itemUid),
			}),
			stringify: (params) => ({
				...params,
				itemUid: String(params.itemUid),
			}),
		},
		component: dirty ? DirtyDraft : () => createElement("p", null, "Item form"),
	});
	const itemDetailRoute = createRoute({
		getParentRoute: () => studioRoute,
		path: "items/$itemUid/detail/$sectionId",
		component: () => createElement("p", null, "Item detail"),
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
				createRoute({
					getParentRoute: () => rootRoute,
					path: "/main-menu",
					component: () => createElement("p", null, "Main menu"),
				}),
				studioRoute.addChildren([
					route("artwork"),
					route("build"),
					route("project"),
					itemRoute,
					itemDetailRoute,
				]),
			]),
		]),
		history: createMemoryHistory({
			initialEntries: [
				dirty ? "/studio/studio-test/items/903/form/identity" : "/studio/studio-test/build",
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
					StudioHostNavigationProvider,
					{
						value: {
							leaveFn: (reason) =>
								router.navigate({
									to: reason === "back" ? "/projects" : "/main-menu",
								}),
						},
					},
					createElement(
						StudioEntryProvider,
						{
							value: "/studio/$projectId",
						},
						createElement(RouterProvider, {
							router,
						}),
					),
				),
			),
		);
	});
	return {
		container,
		owner,
	};
};

export const readActiveWorkspace = (container: HTMLElement) =>
	container.querySelector('[data-ui="ActiveWorkspaceProbe"]')?.textContent;
