import { IdKeySchema } from "~/game-value/schema/IdKeySchema";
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

import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { refreshStudioProjectFx } from "~studio/authoring-session/fx/refreshStudioProjectFx";
import { ProjectRepository } from "~studio/project-authoring/service/ProjectRepository";
import { ProjectRepositoryError } from "~studio/project-authoring/error/ProjectRepositoryError";
import { StudioUnsavedChangesOwnerAtom } from "~studio/authoring-session/atom/StudioUnsavedChangesOwnerAtom";
import { createStudioUnsavedChangesOwnerFx } from "~studio/authoring-session/fx/createStudioUnsavedChangesOwnerFx";
import { StudioShell } from "~studio/authoring-shell/ui/StudioShell";
import { useStudioShellExit } from "~studio/authoring-shell/ui/useStudioShellExit";
import { StudioHistoryBackButton } from "~studio/authoring-shell/ui/StudioHistoryBackButton";
import { StudioHostNavigationProvider } from "~studio/authoring-shell/ui/StudioHostNavigationProvider";
import { useStudioActiveWorkspace } from "~studio/authoring-shell/ui/useStudioActiveWorkspace";
import { useStudioUnsavedChangesRegistration } from "~studio/authoring-session/ui/useStudioUnsavedChangesRegistration";

// @vitest-environment jsdom

import * as AtomRegistry from "effect/reactivity/AtomRegistry";
import { StudioEntryProvider } from "~studio/studio-entry/ui/StudioEntryProvider";

vi.mock("~studio/authoring-session/ui/useStudioProject", () => ({
	useStudioProject: () => ({
		projectId: "studio-test",
		title: "Studio test",
	}),
}));

vi.mock("~studio/authoring-form/ui/useStudioItemSearchOptions", () => ({
	useStudioItemSearchOptions: () => ({
		items: new Map(
			Object.entries({
				101: {
					...createSimpleItem({
						uid: 101,
						title: "item:beta",
					}),
					uid: 101,
				},
			}),
		),
		options: [
			{
				id: 101,
				label: "Beta item",
				meta: "Resource · item:beta",
				terms: [
					101,
					"Beta item",
					"Resource",
				],
			},
		],
	}),
}));

vi.mock("~studio/authoring-form/ui/StudioItemSearchThumbnail", () => ({
	StudioItemSearchThumbnail: () =>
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
	Object.defineProperty(window, "serakkiStudio", {
		configurable: true,
		value: {
			lifecycle: {},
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
	useStudioUnsavedChangesRegistration({
		discardFn: () => undefined,
		id: "test-draft",
		isDirtyFn: () => true,
		isValidFn: () => true,
		ownsRouteFn: (location) =>
			location.routeId === "/desktop/studio/$projectId/items/$itemUid/form/$sectionId" &&
			location.params.projectId === "studio-test" &&
			location.params.itemUid === 903,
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

const createTestRouter = ({
	dirty = false,
	outsideLoaderFn,
}: {
	readonly dirty?: boolean;
	readonly outsideLoaderFn?: () => Promise<void>;
}) => {
	const rootRoute = createRootRoute();
	const studioRoute = createRoute({
		getParentRoute: () => rootRoute,
		path: "/desktop/studio/$projectId",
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
			createRoute({
				getParentRoute: () => rootRoute,
				path: "/outside",
				loader: outsideLoaderFn,
				component: () => createElement("p", null, "Outside"),
			}),
			createRoute({
				getParentRoute: () => rootRoute,
				path: "/desktop/projects",
				component: () => createElement("p", null, "Your games"),
			}),
			createRoute({
				getParentRoute: () => rootRoute,
				path: "/desktop/main-menu",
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
		history: createMemoryHistory({
			initialEntries: [
				dirty
					? "/desktop/studio/studio-test/items/903/form/identity"
					: "/desktop/studio/studio-test/build",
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
									to:
										reason === "back"
											? "/desktop/projects"
											: "/desktop/main-menu",
								}),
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
	return {
		container,
		owner,
	};
};

const readActiveWorkspace = (container: HTMLElement) =>
	container.querySelector('[data-ui="ActiveWorkspaceProbe"]')?.textContent;

describe("StudioShell", () => {
	it("retires submenu hover while an outside loader retains the departing Studio", async () => {
		const departure = gate();
		const router = createTestRouter({
			outsideLoaderFn: () => departure.promise,
		});
		const { container } = await renderRouter(router);
		const groupSelector = '[data-ui="StudioWorkspaceGroup"][data-workspace-group="game"]';
		const group = container.querySelector<HTMLButtonElement>(groupSelector);
		if (group === null) throw new Error("Missing Game workspace group.");
		let pending: Promise<void> | undefined;
		try {
			await act(async () => {
				group.dispatchEvent(
					new MouseEvent("mouseenter", {
						bubbles: true,
					}),
				);
				pending = router.navigate({
					href: "/outside",
				});
				await Promise.resolve();
			});
			expect(router.state.status).toBe("pending");
			const retainedGroup = container.querySelector<HTMLButtonElement>(groupSelector);
			if (retainedGroup === null) throw new Error("Departing Studio was not retained.");
			expect(retainedGroup.disabled).toBe(true);
			await act(async () => {
				retainedGroup.dispatchEvent(
					new MouseEvent("mouseenter", {
						bubbles: true,
					}),
				);
				retainedGroup.click();
				await new Promise((resolveFn) => setTimeout(resolveFn, 120));
			});
			expect(document.querySelector('[data-ui="StudioWorkspaceMenu"]')).toBeNull();
			expect(router.state.location.pathname).toBe("/outside");
			await act(async () => router.history.back());
			await vi.waitFor(() => expect(router.state.status).toBe("idle"));
			const restoredGroup = container.querySelector<HTMLButtonElement>(groupSelector);
			if (restoredGroup === null) throw new Error("Studio did not restore its menu.");
			expect(restoredGroup.disabled).toBe(false);
			await act(async () => restoredGroup.click());
			expect(document.querySelector('[data-ui="StudioWorkspaceMenu"]')).not.toBeNull();
		} finally {
			await act(async () => {
				departure.resolve();
				await pending;
			});
		}
	});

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
		Object.defineProperty(readTestRendererApiFn(), "studio", {
			configurable: true,
			value: {
				awaitIdleFn,
			},
		});
		const back = container.querySelector<HTMLAnchorElement>('[data-ui="OuterBackProbe"]');
		const close = container.querySelector<HTMLButtonElement>('[data-ui="StudioExit"]');
		if (back === null || close === null) throw new Error("Missing Studio navigation controls.");
		try {
			await act(async () => back.click());
			await vi.waitFor(() => expect(awaitIdleFn).toHaveBeenCalledOnce());
			expect(router.state.location.pathname).toBe("/desktop/studio/studio-test/build");
			expect(close.disabled).toBe(true);
			await act(async () => writes.resolve());
			await vi.waitFor(() =>
				expect(router.state.location.pathname).toBe("/desktop/projects"),
			);
		} finally {
			writes.resolve();
		}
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
		Object.defineProperty(readTestRendererApiFn(), "studio", {
			configurable: true,
			value: {
				awaitIdleFn,
			},
		});
		const close = container.querySelector<HTMLButtonElement>('[data-ui="StudioExit"]')!;
		await act(async () => close.click());
		await vi.waitFor(() => expect(awaitIdleFn).toHaveBeenCalledOnce());
		expect(close.disabled).toBe(true);
		const replacementFx = refreshStudioProjectFx({
			isNavigationPendingFn: () => router.state.status === "pending",
			projectId: "studio-test",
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
					awaitProjectIdleFx: () =>
						Effect.sync(() => replacementStarted.resolve()).pipe(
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
			expect(router.state.location.pathname).toBe("/desktop/studio/studio-test/build");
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
		const projectGroup = container.querySelector<HTMLButtonElement>(
			'[data-ui="StudioWorkspaceGroup"][data-workspace-group="project"]',
		);
		if (projectGroup === null) throw new Error("Missing Project workspace group.");
		await act(async () => projectGroup.click());
		const projectLink = document.querySelector<HTMLAnchorElement>(
			'[data-ui="StudioWorkspaceMenu"] [data-workspace-id="project"]',
		);
		if (projectLink === null) throw new Error("Missing Project workspace link.");
		await act(async () => {
			projectLink.click();
			await Promise.resolve();
		});
		await vi.waitFor(() => expect(owner.getSnapshotFn().promptOpen).toBe(true));
		expect(readActiveWorkspace(container)).toBe(acceptedWorkspace);
		expect(projectGroup.getAttribute("data-ui-transitioning")).toBe("false");
		await act(async () => owner.decideFn("cancel"));

		expect(router.state.location.pathname).toBe(
			"/desktop/studio/studio-test/items/903/form/identity",
		);
		expect(container.querySelector('[data-ui="DirtyDraftProbe"]')).not.toBeNull();
		expect(projectGroup.getAttribute("data-ui-transitioning")).toBe("false");
	});
});

beforeAll(() => Effect.runSync(RendererRuntime.installFx(TestRendererLayer)));
afterAll(() => RendererRuntime.dispose());
