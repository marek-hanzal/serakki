import { GameDirectorySelection } from "~/game-catalog/service/GameDirectorySelection";
import { readTestRendererApiFn } from "~test/support/readTestRendererApiFn";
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
import { createTestGameDirectoryStorageFx } from "~test/support/fx/createTestGameDirectoryStorageFx";
import { Effect, Layer } from "effect";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { TestRendererLayer } from "~test/support/layer/TestRendererLayer";
import { StudioProjectTransfer } from "~/project-authoring/service/StudioProjectTransfer";
import { StudioProjectDirectories } from "~/project-authoring/service/StudioProjectDirectories";
import { createElectronStudioProjectTransferFx } from "~/project-authoring/fx/createElectronStudioProjectTransferFx";
import { createTestStudioProjectDirectoriesFx } from "~test/support/fx/createTestStudioProjectDirectoriesFx";
import { StudioProjectHost } from "~/project-authoring/service/StudioProjectHost";
import { createTestStudioProjectHostFx } from "~test/support/fx/createTestStudioProjectHostFx";
import { ProjectRepository } from "~/project-authoring/service/ProjectRepository";
import { UnavailableStudioProjectRepository } from "~test/support/createTestRendererRuntime";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";
import * as Atom from "effect/reactivity/Atom";
import { ProjectCatalogAtom } from "~/project-authoring/atom/ProjectCatalogAtom";
import { RendererCommandRuntime } from "~/application-runtime/atom/RendererCommandRuntime";
import * as Reactivity from "effect/reactivity/Reactivity";

import { act, Component, createElement, type PropsWithChildren } from "react";
import { createRoot } from "react-dom/client";
import { afterAll, beforeAll, vi } from "vitest";
beforeAll(() => Effect.runSync(RendererRuntime.installFx(TestRendererLayer)));
afterAll(() => RendererRuntime.dispose());
import { GameDirectoryCatalog } from "~/game-catalog/service/GameDirectoryCatalog";
import type { ProjectCandidateSchema } from "~/project-authoring/schema/ProjectCandidateSchema";
import { GameDirectoryCatalogOwnerAtom } from "~/game-catalog/atom/GameDirectoryCatalogOwnerAtom";
import { YourGames } from "~/game-selector/ui/YourGames";
import { Route as StudioProjectRoute } from "~/@routes/desktop/studio/$projectId";
import { Route as LoadGameRoute } from "~/@routes/desktop/action/load-game/$packageId";
import { TranslationTestProvider } from "~test/support/TranslationTestProvider";

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);

const roots: Array<ReturnType<typeof createRoot>> = [];
const registries: AtomRegistry.AtomRegistry[] = [];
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
	document.body.replaceChildren();
	Reflect.deleteProperty(window, "serakki");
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
}) => {
	Object.defineProperty(window, "serakki", {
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

	const selectedGameDirectoryCatalog0 = catalog;
	const registry = AtomRegistry.make({
		initialValues: [
			[
				RendererCommandRuntime.layer,
				Layer.mergeAll(
					Layer.succeed(GameDirectoryCatalog, selectedGameDirectoryCatalog0),
					Layer.succeed(
						GameDirectorySelection,
						directorySelection ?? {
							selectImportDirectoryFx: Effect.tryPromise({
								try: selectImportFileFn,
								catch: (cause) => cause,
							}),
						},
					),
					directoryStorage === undefined
						? Layer.effect(
								GameDirectoryStorage,
								createTestGameDirectoryStorageFx(
									() => readTestRendererApiFn().directory,
								),
							)
						: Layer.succeed(GameDirectoryStorage, directoryStorage),
					Layer.effect(
						StudioProjectHost,
						createTestStudioProjectHostFx(() => readTestRendererApiFn().studio),
					),
					Layer.effect(
						StudioProjectTransfer,
						createElectronStudioProjectTransferFx(() => readTestRendererApiFn().studio),
					),
					Layer.effect(
						StudioProjectDirectories,
						createTestStudioProjectDirectoriesFx(() => readTestRendererApiFn().studio),
					),
					Layer.succeed(
						ProjectRepository,
						projectRepository ?? {
							...UnavailableStudioProjectRepository,
							listProjectsFx: Effect.sync(loadProjectsFn),
						},
					),
				).pipe(Layer.provideMerge(Reactivity.layer)),
			],
		],

		defaultIdleTTL: 400,
		scheduleTask,
	});
	registries.push(registry);
	registry.set(GameDirectoryCatalogOwnerAtom, selectedGameDirectoryCatalog0);

	const rootRoute = createRootRoute();
	const selectorRoute = createRoute({
		getParentRoute: () => rootRoute,
		path: "/desktop/games",
		loader: () =>
			Effect.runPromise(
				Effect.gen(function* () {
					yield* Atom.set(ProjectCatalogAtom, {
						action: "refresh",
					});
					yield* Effect.exit(
						Atom.getResult(ProjectCatalogAtom, {
							suspendOnWaiting: true,
						}),
					);
				}).pipe(Effect.provideService(AtomRegistry.AtomRegistry, registry)),
			),
		component: () =>
			createElement(
				TranslationTestProvider,
				undefined,
				createElement(
					RegistryContext.Provider,
					{
						value: registry,
					},
					createElement(SelectorFailureBoundary, null, createElement(YourGames)),
				),
			),
	});
	const mainMenuRoute = createRoute({
		getParentRoute: () => rootRoute,
		path: "/desktop/main-menu",
		component: () => createElement("p", null, "Main menu destination"),
	});
	const loadRoute = createRoute({
		getParentRoute: () => rootRoute,
		path: "/desktop/action/load-game/$packageId",
		beforeLoad: beforeOpenFn,
		params: {
			parse: (params) => LoadGameRoute.options.params?.parse?.(params) ?? params,
			stringify: (params) => LoadGameRoute.options.params?.stringify?.(params) ?? params,
		},
		component: () => createElement("p", null, "Load destination"),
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
		path: "/items/list",
		beforeLoad: beforeOpenFn,
		component: () => createElement("p", null, "Studio destination"),
	});
	const router = createRouter({
		defaultPendingMs: 60_000,
		defaultPendingMinMs: 0,
		routeTree: rootRoute.addChildren([
			selectorRoute,
			mainMenuRoute,
			loadRoute,
			studioParentRoute.addChildren([
				studioProjectRoute.addChildren([
					studioRoute,
				]),
			]),
		]),
		history: createMemoryHistory({
			initialEntries: [
				"/desktop/games",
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
