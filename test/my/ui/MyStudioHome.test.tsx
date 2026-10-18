// @vitest-environment jsdom
import { RegistryContext, scheduleTask } from "@effect/atom-react";
import {
	createMemoryHistory,
	createRootRoute,
	createRoute,
	createRouter,
	RouterProvider,
} from "@tanstack/react-router";
import { Effect, Layer } from "effect";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";
import * as Reactivity from "effect/reactivity/Reactivity";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { RendererCommandRuntime } from "~/application-runtime/atom/RendererCommandRuntime";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { MyStudioHome } from "~/my/ui/MyStudioHome";
import { createMemoryProjectRepositoryFx } from "~/project-authoring/fx/createMemoryProjectRepositoryFx";
import { loadProjectCatalogFx } from "~/project-authoring/fx/loadProjectCatalogFx";
import { ProjectRepositoryError } from "~/project-authoring/error/ProjectRepositoryError";
import {
	ProjectRepository,
	type ProjectRepositoryService,
} from "~/project-authoring/service/ProjectRepository";
import { UnavailableEditorProjectRepository } from "~test/support/createTestRendererRuntime";
import { TranslationTestProvider } from "~test/support/TranslationTestProvider";

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);
const memory = Effect.runSync(
	createMemoryProjectRepositoryFx({
		projects: [],
	}),
);
let rejectListing = false;
let rejectAfterCreate = true;
const reads = vi.fn();
const creates = vi.fn();
const repository: ProjectRepositoryService = {
	...UnavailableEditorProjectRepository,
	listProjectsFx: Effect.suspend(() => {
		reads();
		return rejectListing
			? Effect.fail(
					new ProjectRepositoryError({
						operation: "list-projects",
						message: "Listing failed",
					}),
				)
			: memory.listProjectsFx;
	}),
	createProjectFx: (props) =>
		memory.createProjectFx(props).pipe(
			Effect.tap(() =>
				Effect.sync(() => {
					creates();
					rejectListing = rejectAfterCreate;
				}),
			),
		),
};
const layer = Layer.succeed(ProjectRepository, repository).pipe(
	Layer.provideMerge(Reactivity.layer),
);
beforeAll(() => Effect.runPromise(RendererRuntime.installFx(layer)));
afterAll(() => RendererRuntime.dispose());

it("settles accepted creation despite a failed listing, blocks retained same-turn actions and retries only the listing", async () => {
	const registry = AtomRegistry.make({
		initialValues: [
			[
				RendererCommandRuntime.layer,
				layer,
			],
		],
		scheduleTask,
	});
	const parent = createRootRoute();
	const home = createRoute({
		getParentRoute: () => parent,
		path: "/my/studio/home",
		loader: () =>
			Effect.runPromise(
				loadProjectCatalogFx.pipe(
					Effect.provideService(AtomRegistry.AtomRegistry, registry),
				),
			),
		component: MyStudioHome,
	});
	const project = createRoute({
		getParentRoute: () => parent,
		path: "/my/studio/$projectId/editor/items/list",
	});
	const router = createRouter({
		routeTree: parent.addChildren([
			home,
			project,
		]),
		history: createMemoryHistory({
			initialEntries: [
				"/my/studio/home",
			],
		}),
		defaultPendingMs: 0,
		defaultPendingMinMs: 0,
	});
	const container = document.createElement("div");
	document.body.append(container);
	const root = createRoot(container);
	const buttonFn = (text: string) => {
		const found = [
			...document.querySelectorAll("button"),
		].find((button) => button.textContent === text && !button.disabled);
		if (found === undefined) throw new Error(`Missing ${text} button.`);
		return found;
	};
	try {
		await act(async () => {
			await router.load();
			root.render(
				<TranslationTestProvider>
					<RegistryContext value={registry}>
						<RouterProvider router={router} />
					</RegistryContext>
				</TranslationTestProvider>,
			);
		});
		await vi.waitFor(() =>
			expect(container.querySelector('[data-ui="StudioProjectCreate"]')).not.toBeNull(),
		);
		const refresh = buttonFn("Refresh");
		const readCount = reads.mock.calls.length;
		await act(async () => {
			buttonFn("Create project").click();
			refresh.click();
		});
		expect(reads).toHaveBeenCalledTimes(readCount);
		await act(async () => buttonFn("Create project").click());
		await vi.waitFor(() =>
			expect(document.querySelector('[data-ui="EditorProjectCreateDialog"]')).toBeNull(),
		);
		expect(creates).toHaveBeenCalledOnce();
		expect(container.textContent).toContain("Projects could not be loaded");
		rejectListing = false;
		await act(async () => refresh.click());
		await vi.waitFor(() =>
			expect(container.querySelector('[data-ui="StudioProjectOpen"]')).not.toBeNull(),
		);
		expect(creates).toHaveBeenCalledOnce();
		const open = container.querySelector<HTMLAnchorElement>('[data-ui="StudioProjectOpen"]');
		if (open === null) throw new Error("Missing project link.");
		const beforeCreate = reads.mock.calls.length;
		await act(async () => {
			buttonFn("Create project").click();
			open.click();
		});
		expect(router.state.location.pathname).toBe("/my/studio/home");
		expect(reads).toHaveBeenCalledTimes(beforeCreate);
		await act(async () => buttonFn("Cancel").click());
		rejectAfterCreate = false;
		await act(async () => buttonFn("Create project").click());
		await act(async () => buttonFn("Create project").click());
		await vi.waitFor(() => expect(creates).toHaveBeenCalledTimes(2));
		await vi.waitFor(() =>
			expect(document.querySelector('[data-ui="EditorProjectCreateDialog"]')).toBeNull(),
		);
		await act(async () => refresh.click());
		expect(creates).toHaveBeenCalledTimes(2);
		expect(document.querySelector('[data-ui="EditorProjectCreateDialog"]')).toBeNull();
	} finally {
		await act(async () => root.unmount());
		registry.dispose();
		router.history.destroy();
		container.remove();
	}
});
