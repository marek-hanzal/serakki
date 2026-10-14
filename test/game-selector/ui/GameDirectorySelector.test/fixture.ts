import { RegistryContext, scheduleTask } from "@effect/atom-react";
import {
	createMemoryHistory,
	createRootRoute,
	createRoute,
	createRouter,
	RouterProvider,
} from "@tanstack/react-router";
import { GameDirectoryStorage } from "~/game-catalog/service/GameDirectoryStorage";
import { createElectronGameDirectoryStorageFx } from "~/game-catalog/fx/createElectronGameDirectoryStorageFx";
import { Effect, Layer } from "effect";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { ElectronRendererLayer } from "~/application-runtime/layer/ElectronRendererLayer";
import { EditorProjectTransfer } from "~/project-authoring/service/EditorProjectTransfer";
import { EditorProjectDirectories } from "~/project-authoring/service/EditorProjectDirectories";
import { createElectronEditorProjectTransferFx } from "~/project-authoring/fx/createElectronEditorProjectTransferFx";
import { createElectronEditorProjectDirectoriesFx } from "~/project-authoring/fx/createElectronEditorProjectDirectoriesFx";
import { EditorProjectHost } from "~/project-authoring/service/EditorProjectHost";
import { createElectronEditorProjectHostFx } from "~/project-authoring/fx/createElectronEditorProjectHostFx";
import { ProjectRepository } from "~/project-authoring/service/ProjectRepository";
import { UnavailableEditorProjectRepository } from "~test/support/createTestRendererRuntime";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";
import { RendererCommandRuntime } from "~/application-runtime/atom/RendererCommandRuntime";
import * as Reactivity from "effect/reactivity/Reactivity";

import { act, Component, createElement, type PropsWithChildren } from "react";
import { createRoot } from "react-dom/client";
import { afterAll, beforeAll, vi } from "vitest";
beforeAll(() => Effect.runSync(RendererRuntime.installFx(ElectronRendererLayer)));
afterAll(() => RendererRuntime.dispose());
import { GameDirectoryCatalog } from "~/game-catalog/service/GameDirectoryCatalog";
import type { ProjectCandidate } from "~/project-authoring/schema/ProjectCandidateSchema";
import { GameDirectoryCatalogOwnerAtom } from "~/game-catalog/atom/GameDirectoryCatalogOwnerAtom";
import { YourGames } from "~/game-selector/ui/YourGames";
import { Route as EditorProjectRoute } from "~/@routes/editor/$projectId";
import { Route as LoadGameRoute } from "~/@routes/action/load-game/$packageId";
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
	directoryStorage,
}: {
	readonly catalog: GameDirectoryCatalog;
	readonly selectImportFileFn?: () => Promise<string | null>;
	readonly projects?: ReadonlyArray<ProjectCandidate>;
	readonly loadProjectsFn?: () => ReadonlyArray<ProjectCandidate>;
	readonly directoryStorage?: GameDirectoryStorage;
}) => {
	Object.defineProperty(window, "serakki", {
		configurable: true,
		value: {
			directory: {
				selectImportFileFn,
				importFn: vi.fn(),
				installEditorBuildFn: vi.fn(),
				listFn: vi.fn(),
				readFn: vi.fn(),
				releaseResourcesFn: vi.fn(),
				removeFn: vi.fn(),
			},
		} satisfies Pick<Window["serakki"], "directory">,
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
					directoryStorage === undefined
						? Layer.effect(
								GameDirectoryStorage,
								createElectronGameDirectoryStorageFx(
									() => window.serakki.directory,
								),
							)
						: Layer.succeed(GameDirectoryStorage, directoryStorage),
					Layer.effect(
						EditorProjectHost,
						createElectronEditorProjectHostFx(() => window.serakki.editor),
					),
					Layer.effect(
						EditorProjectTransfer,
						createElectronEditorProjectTransferFx(() => window.serakki.editor),
					),
					Layer.effect(
						EditorProjectDirectories,
						createElectronEditorProjectDirectoriesFx(() => window.serakki.editor),
					),
					Layer.succeed(ProjectRepository, UnavailableEditorProjectRepository),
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
		path: "/games",
		loader: () => loadProjectsFn(),
		component: () =>
			createElement(
				TranslationTestProvider,
				undefined,
				createElement(
					RegistryContext.Provider,
					{
						value: registry,
					},
					createElement(
						SelectorFailureBoundary,
						null,
						createElement(YourGames, {
							projects: selectorRoute.useLoaderData(),
						}),
					),
				),
			),
	});
	const mainMenuRoute = createRoute({
		getParentRoute: () => rootRoute,
		path: "/main-menu",
		component: () => createElement("p", null, "Main menu destination"),
	});
	const loadRoute = createRoute({
		getParentRoute: () => rootRoute,
		path: "/action/load-game/$packageId",
		params: LoadGameRoute.options.params,
		component: () => createElement("p", null, "Load destination"),
	});
	const editorParentRoute = createRoute({
		getParentRoute: () => rootRoute,
		path: "/editor",
	});
	const editorProjectRoute = createRoute({
		getParentRoute: () => editorParentRoute,
		path: "/$projectId",
		params: EditorProjectRoute.options.params,
	});
	const editorRoute = createRoute({
		getParentRoute: () => editorProjectRoute,
		path: "/editor/items/list",
		component: () => createElement("p", null, "Editor destination"),
	});
	const router = createRouter({
		routeTree: rootRoute.addChildren([
			selectorRoute,
			mainMenuRoute,
			loadRoute,
			editorParentRoute.addChildren([
				editorProjectRoute.addChildren([
					editorRoute,
				]),
			]),
		]),
		history: createMemoryHistory({
			initialEntries: [
				"/games",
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
