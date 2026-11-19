import { GameDirectorySelection } from "~/game-catalog/service/GameDirectorySelection";
import type { TestRendererApi } from "~test/support/type/TestRendererApi";
import { RegistryContext, scheduleTask } from "@effect/atom-react";
import {
	createMemoryHistory,
	createRootRoute,
	createRoute,
	createRouter,
	RouterProvider,
} from "@tanstack/react-router";
import { GameDirectoryStorage } from "~/game-catalog/service/GameDirectoryStorage";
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
import { GameDirectoryCatalog } from "~/game-catalog/service/GameDirectoryCatalog";
import type { ProjectCandidateSchema } from "~studio/project-authoring/schema/ProjectCandidateSchema";
import { GameDirectoryCatalogOwnerAtom } from "~/game-catalog/atom/GameDirectoryCatalogOwnerAtom";
import { YourProjects } from "~studio/project-authoring/ui/YourProjects";
import { Route as StudioProjectRoute } from "~studio/@routes/desktop/studio/$projectId";
import { delegateSelectorServiceFn } from "./delegateSelectorServiceFn";

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);

const roots: Array<ReturnType<typeof createRoot>> = [];
const registries: AtomRegistry.AtomRegistry[] = [];
let selectorCase:
	| {
			readonly catalog: GameDirectoryCatalog;
			readonly selection?: GameDirectorySelection;
			readonly storage?: GameDirectoryStorage;
			readonly repository: ProjectRepository.Service;
	  }
	| undefined;
const selectorLayer = Layer.mergeAll(
	Layer.effect(
		GameDirectoryCatalog,
		Effect.map(GameDirectoryCatalog, (service) =>
			delegateSelectorServiceFn(service, () => selectorCase?.catalog),
		),
	),
	Layer.effect(
		GameDirectorySelection,
		Effect.map(GameDirectorySelection, (service) =>
			delegateSelectorServiceFn(service, () => selectorCase?.selection),
		),
	),
	Layer.effect(
		GameDirectoryStorage,
		Effect.map(GameDirectoryStorage, (service) =>
			delegateSelectorServiceFn(service, () => selectorCase?.storage),
		),
	),
	Layer.succeed(
		ProjectRepository,
		delegateSelectorServiceFn(
			UnavailableStudioProjectRepository,
			() => selectorCase?.repository,
		),
	),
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
export const cleanupGameDirectorySelectorTests = async () => {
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

export const renderGameDirectorySelector = async ({
	catalog,
	selectImportFileFn = () => Promise.resolve("/selected/game"),
	projects = [],
	loadProjectsFn = () => projects,
	projectRepository,
	directoryStorage,
	directorySelection,
	beforeOpenFn,
}: {
	readonly catalog: GameDirectoryCatalog;
	readonly selectImportFileFn?: () => Promise<string | null>;
	readonly projects?: ReadonlyArray<ProjectCandidateSchema.Type>;
	readonly loadProjectsFn?: () => ReadonlyArray<ProjectCandidateSchema.Type>;
	readonly projectRepository?: ProjectRepository.Service;
	readonly directoryStorage?: GameDirectoryStorage;
	readonly directorySelection?: GameDirectorySelection;
	readonly beforeOpenFn?: () => Promise<void>;
	readonly initialCollection?: "games" | "projects";
}) => {
	Object.defineProperty(window, "serakkiStudio", {
		configurable: true,
		value: {
			directory: {
				selectImportFileFn,
				importFn: vi.fn(),
				installStudioBuildFn: vi.fn(),
				listFn: vi.fn(),
				readFn: vi.fn(),
				releaseResourcesFn: vi.fn(),
				removeFn: vi.fn(),
			},
		} satisfies Pick<TestRendererApi.Api, "directory">,
	});
	Object.defineProperty(window, "scrollTo", {
		configurable: true,
		value: vi.fn(),
	});

	selectorCase = {
		catalog,
		selection: directorySelection,
		storage: directoryStorage,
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
	registry.set(GameDirectoryCatalogOwnerAtom, catalog);

	const rootRoute = createRootRoute();
	const selectorRoute = createRoute({
		getParentRoute: () => rootRoute,
		path: "/desktop/projects",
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
		path: "/desktop/main-menu",
		component: () => createElement("p", null, "Main menu destination"),
	});
	const studioParentRoute = createRoute({
		getParentRoute: () => rootRoute,
		path: "/desktop/studio",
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
			selectorRoute,
			mainMenuRoute,
			studioParentRoute.addChildren([
				studioProjectRoute.addChildren([
					studioRoute,
				]),
			]),
		]),
		history: createMemoryHistory({
			initialEntries: [
				"/desktop/projects",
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
