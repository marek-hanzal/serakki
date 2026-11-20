import { RegistryContext, scheduleTask } from "@effect/atom-react";
import {
	createMemoryHistory,
	createRootRoute,
	createRoute,
	createRouter,
	RouterProvider,
} from "@tanstack/react-router";
import { Effect, Layer } from "effect";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { TestRendererLayer } from "~test/support/layer/TestRendererLayer";
import { ProjectRepository } from "~studio/project-authoring/service/ProjectRepository";
import { UnavailableStudioProjectRepository } from "~test/support/createTestRendererRuntime";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";
import { loadProjectCatalogFx } from "~studio/project-authoring/fx/loadProjectCatalogFx";
import { act, Component, createElement, type PropsWithChildren } from "react";
import { createRoot } from "react-dom/client";
import { afterAll, beforeAll, vi } from "vitest";
import type { ProjectCandidateSchema } from "~studio/project-authoring/schema/ProjectCandidateSchema";
import { YourProjects } from "~studio/project-authoring/ui/YourProjects";
import { Route as StudioProjectRoute } from "~studio/@routes/_app/studio/$projectId";
import { delegateSelectorServiceFn } from "./delegateSelectorServiceFn";

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);

const roots: Array<ReturnType<typeof createRoot>> = [];
const registries: AtomRegistry.AtomRegistry[] = [];
let selectorCase:
	| {
			readonly repository: ProjectRepository.Service;
	  }
	| undefined;
const selectorLayer = Layer.succeed(
	ProjectRepository,
	delegateSelectorServiceFn(UnavailableStudioProjectRepository, () => selectorCase?.repository),
).pipe(Layer.provideMerge(TestRendererLayer));
beforeAll(() => Effect.runSync(RendererRuntime.installFx(selectorLayer)));
afterAll(() => RendererRuntime.dispose());

class SelectorFailureBoundary extends Component<
	PropsWithChildren,
	{
		failed: boolean;
	}
> {
	state = {
		failed: false,
	};
	static getDerivedStateFromError() {
		return {
			failed: true,
		};
	}
	render() {
		return this.state.failed ? null : this.props.children;
	}
}
export const cleanupProjectCatalogTests = async () => {
	await act(async () => {
		for (const root of roots.splice(0)) root.unmount();
	});
	for (const registry of registries.splice(0)) registry.dispose();
	selectorCase = undefined;
	document.body.replaceChildren();
	Reflect.deleteProperty(window, "serakkiStudio");
};

export const buttonByText = (container: ParentNode, text: string) => {
	const button = Array.from(container.querySelectorAll("button")).find(
		(candidate) => candidate.textContent === text,
	);
	if (!(button instanceof HTMLButtonElement)) throw new Error(`Expected ${text} button.`);
	return button;
};

export const renderProjectCatalog = async ({
	projects = [],
	loadProjectsFn = () => projects,
	projectRepository,
	beforeOpenFn,
}: {
	readonly projects?: ReadonlyArray<ProjectCandidateSchema.Type>;
	readonly loadProjectsFn?: () => ReadonlyArray<ProjectCandidateSchema.Type>;
	readonly projectRepository?: ProjectRepository.Service;
	readonly beforeOpenFn?: () => Promise<void>;
}) => {
	Object.defineProperty(window, "serakkiStudio", {
		configurable: true,
		value: {},
	});
	Object.defineProperty(window, "scrollTo", {
		configurable: true,
		value: vi.fn(),
	});

	selectorCase = {
		repository: projectRepository ?? {
			...UnavailableStudioProjectRepository,
			listProjectsFx: Effect.sync(loadProjectsFn),
		},
	};
	const registry = AtomRegistry.make({
		defaultIdleTTL: 400,
		scheduleTask,
	});
	registries.push(registry);

	const rootRoute = createRootRoute();
	const rootRouteApp = createRoute({
		getParentRoute: () => rootRoute,
		id: "_app",
	});
	const selectorRoute = createRoute({
		getParentRoute: () => rootRoute,
		path: "/projects",
		loader: () =>
			Effect.runPromise(
				loadProjectCatalogFx({
					refresh: false,
				}).pipe(Effect.provideService(AtomRegistry.AtomRegistry, registry)),
			),
		component: () =>
			createElement(
				RegistryContext.Provider,
				{
					value: registry,
				},
				createElement(SelectorFailureBoundary, null, createElement(YourProjects)),
			),
	});
	const mainMenuRoute = createRoute({
		getParentRoute: () => rootRoute,
		path: "/main-menu",
		component: () => createElement("p", null, "Main menu destination"),
	});
	const studioParentRoute = createRoute({
		getParentRoute: () => rootRouteApp,
		path: "/studio",
	});
	const studioProjectRoute = createRoute({
		getParentRoute: () => studioParentRoute,
		path: "/$projectId",
		params: StudioProjectRoute.options.params,
	});
	const studioRoute = createRoute({
		getParentRoute: () => studioProjectRoute,
		path: "/",
		beforeLoad: beforeOpenFn,
		component: () => createElement("p", null, "Studio destination"),
	});
	const router = createRouter({
		defaultPendingMs: 60_000,
		defaultPendingMinMs: 0,
		routeTree: rootRoute.addChildren([
			rootRouteApp.addChildren([
				selectorRoute,
				mainMenuRoute,
				studioParentRoute.addChildren([
					studioProjectRoute.addChildren([
						studioRoute,
					]),
				]),
			]),
		]),
		history: createMemoryHistory({
			initialEntries: [
				"/projects",
			],
		}),
	});
	await router.load();

	const container = document.createElement("div");
	document.body.append(container);
	const caughtFn = vi.fn();
	const root = createRoot(container, {
		onCaughtError: caughtFn,
	});
	roots.push(root);
	await act(async () => {
		root.render(
			createElement(RouterProvider, {
				router,
			}),
		);
	});
	return {
		container,
		router,
		caughtFn,
	};
};
