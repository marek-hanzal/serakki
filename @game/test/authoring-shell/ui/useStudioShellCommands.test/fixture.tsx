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
import { StudioUnsavedChangesOwnerAtom } from "~/authoring-session/atom/StudioUnsavedChangesOwnerAtom";
import { createStudioUnsavedChangesOwnerFx } from "~/authoring-session/fx/createStudioUnsavedChangesOwnerFx";
import { useStudioUnsavedChangesRegistration } from "~/authoring-session/ui/useStudioUnsavedChangesRegistration";
import { StudioHostNavigationProvider } from "~/authoring-shell/ui/StudioHostNavigationProvider";
import { useStudioShellCommands } from "~/authoring-shell/ui/useStudioShellCommands";
import { useStudioNavigationBlocker } from "~/authoring-shell/ui/useStudioNavigationBlocker";
import { createProjectWriteAdmissionFx } from "~/project-authoring/fx/createProjectWriteAdmissionFx";
import { ProjectRepository } from "~/project-authoring/service/ProjectRepository";
import { ProjectWriteAdmission } from "~/project-authoring/service/ProjectWriteAdmission";

import { UnavailableStudioProjectRepository } from "~test/support/createTestRendererRuntime";
import type { RootContext } from "~/application-shell/context/RootContext";
import { Route as DesktopStudioRoute } from "~/@routes/desktop/studio";
import { createGameDirectoryCatalogFx } from "~/game-catalog/fx/createGameDirectoryCatalogFx";
import { GameDirectoryCatalog } from "~/game-catalog/service/GameDirectoryCatalog";
import { GameDirectoryStorage } from "~/game-catalog/service/GameDirectoryStorage";
import { UnusedGameDirectoryStorage } from "~test/support/UnusedGameDirectoryStorage";

import * as AtomRegistry from "effect/reactivity/AtomRegistry";
import { StudioEntryProvider } from "~/studio-entry/ui/StudioEntryProvider";

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);

const registry = RendererAtomRegistry;
export const owner = Effect.runSync(createStudioUnsavedChangesOwnerFx());
export const admission = Effect.runSync(createProjectWriteAdmissionFx);
export let awaitIdleFn = vi.fn<(projectId: string) => Promise<void>>(async () => undefined);
export let removeCatalogFn = vi.fn<() => Promise<void>>(async () => undefined);
export const catalogIdleFn = vi.fn();
export const catalog = Effect.runSync(
	createGameDirectoryCatalogFx().pipe(
		Effect.provideService(GameDirectoryStorage, {
			...UnusedGameDirectoryStorage,
			listFx: Effect.succeed([]),
			removeFx: () => Effect.promise(() => removeCatalogFn()),
		}),
	),
);
let root: ReturnType<typeof createRoot> | undefined;

beforeAll(async () => {
	Reflect.deleteProperty(window, "serakki");
	registry.set(StudioUnsavedChangesOwnerAtom, owner);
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
					...UnavailableStudioProjectRepository,
					awaitProjectIdleFx: (projectId) => Effect.promise(() => awaitIdleFn(projectId)),
				}),
			),
		),
	);
});

beforeEach(() => {
	awaitIdleFn = vi.fn<(projectId: string) => Promise<void>>(async () => undefined);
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
	let commands: useStudioShellCommands.Output | undefined;
	const Probe = () => {
		const { projectId } = projectRoute.useParams();
		useStudioUnsavedChangesRegistration({
			id: `${projectId}:draft`,
			discardFn,
			isDirtyFn: () => dirty,
			isValidFn: () => true,
			ownsRouteFn: () => false,
			saveFn,
		});
		commands = useStudioShellCommands({
			projectId,
		});
		return createElement("button", {
			"data-ui": "ExitProbe",
			disabled: commands.exit.disabled,
			onClick: commands.exit.closeFn,
		});
	};
	const rootRoute = createRootRouteWithContext<RootContext>()({
		component: desktopHost ? DesktopStudioRoute.options.component : Outlet,
	});
	const DesktopProbe = () => {
		useStudioNavigationBlocker();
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
					StudioHostNavigationProvider,
					{
						value: {
							leaveFn: leaveFn ?? (async () => undefined),
						},
					},
					createElement(
						StudioEntryProvider,
						{
							value: "/desktop/studio/$projectId",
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
