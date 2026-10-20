import { readTestRendererApiFn } from "~test/support/readTestRendererApiFn";
import { TestRendererLayer } from "~test/support/layer/TestRendererLayer";
import { ApplicationDiagnostics } from "~/application-diagnostics/service/ApplicationDiagnostics";
import { createTestApplicationDiagnosticsFx } from "~test/support/fx/createTestApplicationDiagnosticsFx";
import { createSimpleItem } from "~test/game-config-validation/support/gameValidationTestSource";
import { RegistryContext, scheduleTask } from "@effect/atom-react";
import {
	createMemoryHistory,
	createRootRoute,
	createRoute,
	createRouter,
	Outlet,
	RouterProvider,
} from "@tanstack/react-router";
import { Effect, Exit } from "effect";
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterAll, beforeAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TranslationTestProvider } from "~test/support/TranslationTestProvider";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { refreshEditorProjectFx } from "~/authoring-session/fx/refreshEditorProjectFx";
import { ProjectRepository } from "~/project-authoring/service/ProjectRepository";
import { ProjectRepositoryError } from "~/project-authoring/error/ProjectRepositoryError";
import { EditorUnsavedChangesOwnerAtom } from "~/authoring-session/atom/EditorUnsavedChangesOwnerAtom";
import { createEditorUnsavedChangesOwnerFx } from "~/authoring-session/fx/createEditorUnsavedChangesOwnerFx";
import { EditorShell } from "~/authoring-shell/ui/EditorShell";
import { useEditorShellExit } from "~/authoring-shell/ui/useEditorShellExit";
import { EditorHistoryBackButton } from "~/authoring-shell/ui/EditorHistoryBackButton";
import { EditorHostNavigationProvider } from "~/authoring-shell/ui/EditorHostNavigationProvider";
import { useEditorActiveWorkspace } from "~/authoring-shell/ui/useEditorActiveWorkspace";
import { useEditorUnsavedChangesRegistration } from "~/authoring-session/ui/useEditorUnsavedChangesRegistration";

// @vitest-environment jsdom

import * as AtomRegistry from "effect/reactivity/AtomRegistry";

vi.mock("~/authoring-session/ui/useEditorProject", () => ({
	useEditorProject: () => ({
		projectId: "editor-test",
		title: "Editor test",
	}),
}));

vi.mock("~/authoring-form/ui/useEditorItemSearchOptions", () => ({
	useEditorItemSearchOptions: () => ({
		items: new Map(
			Object.entries({
				"item:beta": {
					...createSimpleItem("item:beta"),
					uid: "item:beta",
				},
			}),
		),
		options: [
			{
				id: "item:beta",
				label: "Beta item",
				meta: "Resource · item:beta",
				terms: [
					"item:beta",
					"Beta item",
					"Resource",
				],
			},
		],
	}),
}));

vi.mock("~/authoring-form/ui/EditorItemSearchThumbnail", () => ({
	EditorItemSearchThumbnail: () =>
		createElement("span", {
			"data-ui": "ItemThumbnailProbe",
		}),
}));

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);

const roots: Array<ReturnType<typeof createRoot>> = [];
const registries: Array<AtomRegistry.AtomRegistry> = [];
beforeEach(() => {
	Object.defineProperty(window, "scrollTo", {
		configurable: true,
		value: vi.fn(),
	});
	Object.defineProperty(window, "serakki", {
		configurable: true,
		value: {
			lifecycle: {
				onCloseFailedFn: () => () => undefined,
			},
		},
	});
});

afterEach(async () => {
	await act(async () => {
		for (const root of roots.splice(0)) root.unmount();
	});
	for (const registry of registries.splice(0)) registry.dispose();
	document.body.replaceChildren();
});

const gate = () => {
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
	useEditorUnsavedChangesRegistration({
		discardFn: () => undefined,
		id: "test-draft",
		isDirtyFn: () => true,
		isValidFn: () => true,
		ownsRouteFn: (location) =>
			location.routeId ===
				"/desktop/studio/$projectId/editor/items/$itemUid/form/$sectionId" &&
			location.params.projectId === "editor-test" &&
			location.params.itemUid === "test",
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
		useEditorActiveWorkspace("editor-test").activeWorkspace,
	);

const OuterBackProbe = () => {
	const exit = useEditorShellExit();
	return createElement(EditorHistoryBackButton, {
		"data-ui": "OuterBackProbe",
		to: ".",
		disabled: exit.disabled,
		onFallbackFn: exit.backFn,
	});
};

const createTestRouter = ({
	artworkLoader,
	dirty = false,
	projectLoader,
}: {
	readonly artworkLoader?: () => Promise<void>;
	readonly dirty?: boolean;
	readonly projectLoader?: () => Promise<void>;
}) => {
	const rootRoute = createRootRoute();
	const editorRoute = createRoute({
		getParentRoute: () => rootRoute,
		path: "/desktop/studio/$projectId",
		component: () =>
			createElement(
				EditorShell,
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
	const route = (path: "artwork" | "build" | "project", loader?: () => Promise<void>) =>
		createRoute({
			getParentRoute: () => editorRoute,
			path,
			...(loader === undefined
				? {}
				: {
						loader,
					}),
			component: () => createElement("p", null, path),
		});
	const itemRoute = createRoute({
		getParentRoute: () => editorRoute,
		path: "editor/items/test/form/identity",
		component: dirty ? DirtyDraft : () => createElement("p", null, "Item form"),
	});
	const itemDetailRoute = createRoute({
		getParentRoute: () => editorRoute,
		path: "editor/items/$itemUid/detail/$sectionId",
		component: () => createElement("p", null, "Item detail"),
	});
	return createRouter({
		routeTree: rootRoute.addChildren([
			createRoute({
				getParentRoute: () => rootRoute,
				path: "/desktop/games",
				component: () => createElement("p", null, "Your games"),
			}),
			createRoute({
				getParentRoute: () => rootRoute,
				path: "/desktop/main-menu",
				component: () => createElement("p", null, "Main menu"),
			}),
			editorRoute.addChildren([
				route("artwork", artworkLoader),
				route("build"),
				route("project", projectLoader),
				itemRoute,
				itemDetailRoute,
			]),
		]),
		history: createMemoryHistory({
			initialEntries: [
				dirty
					? "/desktop/studio/editor-test/editor/items/test/form/identity"
					: "/desktop/studio/editor-test/build",
			],
		}),
		defaultPendingMs: 60_000,
	});
};

const renderRouter = async (router: ReturnType<typeof createTestRouter>) => {
	await router.load();
	const registry = AtomRegistry.make({
		scheduleTask,
	});
	const owner = Effect.runSync(createEditorUnsavedChangesOwnerFx());
	registry.set(EditorUnsavedChangesOwnerAtom, owner);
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
					TranslationTestProvider,
					null,
					createElement(
						EditorHostNavigationProvider,
						{
							value: {
								leaveFn: (reason) =>
									router.navigate({
										to:
											reason === "back"
												? "/desktop/games"
												: "/desktop/main-menu",
									}),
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
	return {
		container,
		owner,
	};
};

const readLink = (container: HTMLElement, workspace: string) => {
	const link = container.querySelector<HTMLAnchorElement>(`[data-workspace-id="${workspace}"]`);
	if (link === null) throw new Error(`Missing ${workspace} editor tab.`);
	return link;
};

const readActiveWorkspace = (container: HTMLElement) =>
	container.querySelector('[data-ui="ActiveWorkspaceProbe"]')?.textContent;

describe("EditorShell", () => {
	it("uses the same guarded shell exit when an outer Back has no earlier history", async () => {
		const router = createTestRouter({});
		const { container } = await renderRouter(router);
		const writes = gate();
		const awaitIdleFn = vi.fn(async () => {
			await writes.promise;
			return {
				type: "success" as const,
				value: undefined,
			};
		});
		Object.defineProperty(readTestRendererApiFn(), "editor", {
			configurable: true,
			value: {
				awaitIdleFn,
			},
		});
		const back = container.querySelector<HTMLAnchorElement>('[data-ui="OuterBackProbe"]');
		const close = container.querySelector<HTMLButtonElement>('[data-ui="EditorExit"]');
		if (back === null || close === null) throw new Error("Missing Editor navigation controls.");
		try {
			await act(async () => back.click());
			await vi.waitFor(() => expect(awaitIdleFn).toHaveBeenCalledOnce());
			expect(router.state.location.pathname).toBe("/desktop/studio/editor-test/build");
			expect(close.disabled).toBe(true);
			await act(async () => writes.resolve());
			await vi.waitFor(() => expect(router.state.location.pathname).toBe("/desktop/games"));
		} finally {
			writes.resolve();
		}
	});

	it("opens the item Spotlight through Mod+Shift+K and navigates to the selected detail", async () => {
		const router = createTestRouter({});
		const { container } = await renderRouter(router);

		await act(async () => {
			document.dispatchEvent(
				new KeyboardEvent("keydown", {
					key: "k",
					code: "KeyK",
					ctrlKey: true,
					shiftKey: true,
					bubbles: true,
					cancelable: true,
				}),
			);
			await Promise.resolve();
		});

		const search = container.querySelector<HTMLInputElement>('input[type="search"]');
		if (search === null) throw new Error("Expected Editor item Spotlight search.");
		expect(container.querySelector('[data-ui="EditorItemSpotlight"]')).not.toBeNull();
		expect(document.activeElement).toBe(search);

		await act(async () => {
			search.dispatchEvent(
				new KeyboardEvent("keydown", {
					key: "Enter",
					bubbles: true,
					cancelable: true,
				}),
			);
			await Promise.resolve();
		});

		await vi.waitFor(() =>
			expect(router.state.location.pathname).toBe(
				"/desktop/studio/editor-test/editor/items/item%3Abeta/detail/identity",
			),
		);
		expect(container.querySelector('[data-ui="EditorItemSpotlight"]')).toBeNull();
	});

	it("projects only the latest accepted destination during rapid navigation", async () => {
		const project = gate();
		const artwork = gate();
		const router = createTestRouter({
			artworkLoader: () => artwork.promise,
			projectLoader: () => project.promise,
		});
		const { container } = await renderRouter(router);

		let projectNavigation!: Promise<void>;
		await act(async () => {
			projectNavigation = router.navigate({
				to: "/desktop/studio/$projectId/project",
				params: {
					projectId: "editor-test",
				},
			});
		});
		expect(readActiveWorkspace(container)).toBe("project");
		expect(readLink(container, "project").getAttribute("data-ui-transitioning")).toBe("true");
		let artworkNavigation!: Promise<void>;
		await act(async () => {
			artworkNavigation = router.navigate({
				to: "/desktop/studio/$projectId/artwork",
				params: {
					projectId: "editor-test",
				},
			});
		});

		expect(readActiveWorkspace(container)).toBe("artwork");
		expect(readLink(container, "project").getAttribute("data-ui-transitioning")).toBe("false");
		expect(readLink(container, "artwork").getAttribute("data-ui-transitioning")).toBe("true");
		await act(async () => {
			artwork.resolve();
			await artworkNavigation;
			project.resolve();
			await projectNavigation;
		});
		expect(router.state.location.pathname).toBe("/desktop/studio/editor-test/artwork");
		expect(readActiveWorkspace(container)).toBe("artwork");
		expect(readLink(container, "artwork").getAttribute("data-ui-transitioning")).toBe("false");
	});

	it("keeps Close usable after refresh rejects while exit is waiting for writes", async () => {
		const router = createTestRouter({});
		const { container } = await renderRouter(router);
		const exitIdle = gate();
		const replacement = gate();
		const replacementStarted = gate();
		const awaitIdleFn = vi.fn(async () => ({
			type: "success" as const,
			value: undefined,
		}));
		awaitIdleFn.mockImplementationOnce(async () => {
			await exitIdle.promise;
			return {
				type: "success" as const,
				value: undefined,
			};
		});
		Object.defineProperty(readTestRendererApiFn(), "editor", {
			configurable: true,
			value: {
				awaitIdleFn,
			},
		});
		const close = container.querySelector<HTMLButtonElement>('[data-ui="EditorExit"]')!;
		await act(async () => close.click());
		await vi.waitFor(() => expect(awaitIdleFn).toHaveBeenCalledOnce());
		expect(close.disabled).toBe(true);
		const replacementFx = refreshEditorProjectFx({
			isNavigationPendingFn: () => router.state.status === "pending",
			projectId: "editor-test",
		}).pipe(
			Effect.provideService(
				ApplicationDiagnostics,
				Effect.runSync(
					createTestApplicationDiagnosticsFx(() =>
						typeof window === "undefined"
							? undefined
							: readTestRendererApiFn()?.diagnostics,
					),
				),
			),
		);
		const repository = RendererRuntime.runSync(ProjectRepository);
		const pending = RendererRuntime.runPromiseExit(
			replacementFx.pipe(
				Effect.provideService(ProjectRepository, {
					...repository,
					awaitIdleFx: Effect.sync(() => replacementStarted.resolve()).pipe(
						Effect.andThen(Effect.promise(() => replacement.promise)),
						Effect.andThen(
							Effect.fail(
								new ProjectRepositoryError({
									operation: "await-idle",
									message: "Pending replacement failed.",
								}),
							),
						),
					),
				}),
			),
		);
		try {
			await replacementStarted.promise;
			await act(async () => {
				exitIdle.resolve();
				await exitIdle.promise;
			});
			await act(async () => {
				replacement.resolve();
				expect(Exit.isFailure(await pending)).toBe(true);
			});
			expect(router.state.location.pathname).toBe("/desktop/studio/editor-test/build");
			expect(close.disabled).toBe(false);
			await act(async () => close.click());
			await vi.waitFor(() =>
				expect(router.state.location.pathname).toBe("/desktop/main-menu"),
			);
		} finally {
			exitIdle.resolve();
			replacement.resolve();
			await pending;
		}
	});

	it("keeps a dirty draft mounted when workspace navigation is canceled", async () => {
		const router = createTestRouter({
			dirty: true,
		});
		const { container, owner } = await renderRouter(router);
		const acceptedWorkspace = readActiveWorkspace(container);
		await act(async () => {
			readLink(container, "project").click();
			await Promise.resolve();
		});
		await vi.waitFor(() => expect(owner.getSnapshotFn().promptOpen).toBe(true));
		expect(readActiveWorkspace(container)).toBe(acceptedWorkspace);
		expect(readLink(container, "project").getAttribute("data-ui-transitioning")).toBe("false");
		await act(async () => owner.decideFn("cancel"));

		expect(router.state.location.pathname).toBe(
			"/desktop/studio/editor-test/editor/items/test/form/identity",
		);
		expect(container.querySelector('[data-ui="DirtyDraftProbe"]')).not.toBeNull();
		expect(readLink(container, "project").getAttribute("data-ui-transitioning")).toBe("false");
	});

	it("uses dialog-only c and s shortcuts for the pending leave decision", async () => {
		const router = createTestRouter({
			dirty: true,
		});
		const { container, owner } = await renderRouter(router);
		const requestLeaveFn = async () => {
			await act(async () => {
				readLink(container, "project").click();
				await Promise.resolve();
			});
			await vi.waitFor(() => expect(owner.getSnapshotFn().promptOpen).toBe(true));
		};
		const pressDialogShortcutFn = (key: string) => {
			const dialog = container.querySelector('[data-ui="EditorUnsavedChangesDialog"]');
			if (dialog === null) throw new Error("Missing unsaved-changes dialog.");
			const event = new KeyboardEvent("keydown", {
				key,
				bubbles: true,
				cancelable: true,
			});
			dialog.dispatchEvent(event);
			return event;
		};

		await requestLeaveFn();
		await act(async () => {
			expect(pressDialogShortcutFn("c").defaultPrevented).toBe(true);
		});
		expect(owner.getSnapshotFn().promptOpen).toBe(false);
		expect(router.state.location.pathname).toBe(
			"/desktop/studio/editor-test/editor/items/test/form/identity",
		);

		await requestLeaveFn();
		await act(async () => {
			expect(pressDialogShortcutFn("s").defaultPrevented).toBe(true);
		});
		await vi.waitFor(() =>
			expect(router.state.location.pathname).toBe("/desktop/studio/editor-test/project"),
		);
	});
});

beforeAll(() => Effect.runSync(RendererRuntime.installFx(TestRendererLayer)));
afterAll(() => RendererRuntime.dispose());
