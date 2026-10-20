import { createTestRootContextFn } from "~test/application-shell/fn/createTestRootContextFn";
import { RegistryContext } from "@effect/atom-react";
import {
	createMemoryHistory,
	createRootRouteWithContext,
	createRoute,
	createRouter,
	Outlet,
	RouterProvider,
} from "@tanstack/react-router";
import { Effect, Layer } from "effect";
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterAll, afterEach, beforeAll, beforeEach, vi } from "vitest";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { RendererAtomRegistry } from "~/application-runtime/atom/RendererAtomRegistry";
import { EditorUnsavedChangesOwnerAtom } from "~/authoring-session/atom/EditorUnsavedChangesOwnerAtom";
import { createEditorUnsavedChangesOwnerFx } from "~/authoring-session/fx/createEditorUnsavedChangesOwnerFx";
import { useEditorUnsavedChangesRegistration } from "~/authoring-session/ui/useEditorUnsavedChangesRegistration";
import { EditorHostNavigationProvider } from "~/authoring-shell/ui/EditorHostNavigationProvider";
import { useEditorShellCommands } from "~/authoring-shell/ui/useEditorShellCommands";
import { useEditorNavigationBlocker } from "~/authoring-shell/ui/useEditorNavigationBlocker";
import { createProjectWriteAdmissionFx } from "~/project-authoring/fx/createProjectWriteAdmissionFx";
import { ProjectRepository } from "~/project-authoring/service/ProjectRepository";
import { ProjectWriteAdmission } from "~/project-authoring/service/ProjectWriteAdmission";
import { TranslationTestProvider } from "~test/support/TranslationTestProvider";
import { UnavailableEditorProjectRepository } from "~test/support/createTestRendererRuntime";
import type { RootContext } from "~/application-shell/context/RootContext";
import { Route as DesktopEditorRoute } from "~/@routes/desktop/studio";
import { createGameDirectoryCatalogFx } from "~/game-catalog/fx/createGameDirectoryCatalogFx";
import { GameDirectoryCatalog } from "~/game-catalog/service/GameDirectoryCatalog";
import { GameDirectoryStorage } from "~/game-catalog/service/GameDirectoryStorage";
import { UnusedGameDirectoryStorage } from "~test/support/UnusedGameDirectoryStorage";

import * as AtomRegistry from "effect/reactivity/AtomRegistry";

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);

const registry = RendererAtomRegistry;
export const owner = Effect.runSync(createEditorUnsavedChangesOwnerFx());
export const admission = Effect.runSync(createProjectWriteAdmissionFx);
export let awaitIdleFn = vi.fn<() => Promise<void>>(async () => undefined);
export let removeCatalogFn = vi.fn<() => Promise<void>>(async () => undefined);
export const catalogIdleFn = vi.fn();
export const catalog = Effect.runSync(
	createGameDirectoryCatalogFx({
		listFx: Effect.succeed([]),
		removeFx: () => Effect.promise(() => removeCatalogFn()),
	}).pipe(Effect.provideService(GameDirectoryStorage, UnusedGameDirectoryStorage)),
);
let root: ReturnType<typeof createRoot> | undefined;

beforeAll(async () => {
	Reflect.deleteProperty(window, "serakki");
	registry.set(EditorUnsavedChangesOwnerAtom, owner);
	await Effect.runPromise(
		RendererRuntime.installFx(
			Layer.mergeAll(
				Layer.succeed(AtomRegistry.AtomRegistry, registry),
				Layer.succeed(ProjectWriteAdmission, admission),
				Layer.succeed(GameDirectoryCatalog, {
					...catalog,
					awaitIdleFx: Effect.sync(catalogIdleFn).pipe(
						Effect.andThen(catalog.awaitIdleFx),
					),
				}),
				Layer.succeed(ProjectRepository, {
					...UnavailableEditorProjectRepository,
					awaitIdleFx: Effect.promise(() => awaitIdleFn()),
				}),
			),
		),
	);
});

beforeEach(() => {
	awaitIdleFn = vi.fn<() => Promise<void>>(async () => undefined);
	removeCatalogFn = vi.fn<() => Promise<void>>(async () => undefined);
});

afterEach(async () => {
	await act(async () => root?.unmount());
	root = undefined;
	document.body.replaceChildren();
});

afterAll(async () => {
	await RendererRuntime.dispose();
	registry.dispose();
});

export const gateFn = () => {
	let resolveFn: () => void = () => undefined;
	const promise = new Promise<void>((resolve) => {
		resolveFn = resolve;
	});
	return {
		promise,
		resolveFn,
	};
};

export const renderFn = async ({
	dirty: initiallyDirty = false,
	leaveFn,
	desktopHost = false,
	onSaveFn = async () => undefined,
	onDiscardFn = () => undefined,
}: {
	readonly dirty?: boolean;
	readonly leaveFn?: () => Promise<void>;
	readonly desktopHost?: boolean;
	readonly onSaveFn?: () => Promise<void>;
	readonly onDiscardFn?: () => void;
}) => {
	let dirty = initiallyDirty;
	const saveFn = vi.fn(async () => {
		await onSaveFn();
		dirty = false;
		return true;
	});
	const discardFn = vi.fn(() => {
		onDiscardFn();
		dirty = false;
	});
	let commands: useEditorShellCommands.Output | undefined;
	const Probe = () => {
		const { projectId } = projectRoute.useParams();
		useEditorUnsavedChangesRegistration({
			id: `${projectId}:draft`,
			discardFn,
			isDirtyFn: () => dirty,
			isValidFn: () => true,
			ownsRouteFn: () => false,
			saveFn,
		});
		commands = useEditorShellCommands({
			projectId,
		});
		return createElement("button", {
			"data-ui": "ExitProbe",
			disabled: commands.exit.disabled,
			onClick: commands.exit.closeFn,
		});
	};
	const rootRoute = createRootRouteWithContext<RootContext>()({
		component: desktopHost ? DesktopEditorRoute.options.component : Outlet,
	});
	const DesktopProbe = () => {
		useEditorNavigationBlocker();
		return createElement(Probe);
	};
	const projectRoute = createRoute({
		getParentRoute: () => rootRoute,
		path: "desktop/studio/$projectId",
		component: desktopHost ? DesktopProbe : Probe,
	});
	const router = createRouter({
		routeTree: rootRoute.addChildren([
			projectRoute,
			createRoute({
				getParentRoute: () => rootRoute,
				path: "desktop/main-menu",
				component: () => null,
			}),
			createRoute({
				getParentRoute: () => rootRoute,
				path: "desktop/games",
				component: () => null,
			}),
		]),
		context: createTestRootContextFn({
			rendererRuntime: RendererRuntime,
		}),
		history: createMemoryHistory({
			initialEntries: [
				"/desktop/studio/project",
			],
		}),
	});
	await router.load();
	const container = document.createElement("div");
	document.body.append(container);
	root = createRoot(container);
	await act(async () => {
		root?.render(
			createElement(
				RegistryContext.Provider,
				{
					value: registry,
				},
				createElement(
					TranslationTestProvider,
					null,
					createElement(
						EditorHostNavigationProvider,
						{
							value: {
								leaveFn: leaveFn ?? (async () => undefined),
							},
						},
						createElement(RouterProvider, {
							router,
						}),
					),
				),
			),
		);
	});
	const button = container.querySelector<HTMLButtonElement>('[data-ui="ExitProbe"]');
	if (button === null) throw new Error("Missing shell exit probe.");
	return {
		button,
		readCommandsFn: () => {
			if (commands === undefined) throw new Error("Missing shell commands.");
			return commands;
		},
		router,
		discardFn,
		saveFn,
		editFn: () => {
			dirty = true;
		},
		replaceProjectFn: () =>
			router.navigate({
				to: "/desktop/studio/$projectId",
				params: {
					projectId: "successor",
				},
			}),
		unmountFn: () => {
			root?.unmount();
			root = undefined;
		},
	};
};
