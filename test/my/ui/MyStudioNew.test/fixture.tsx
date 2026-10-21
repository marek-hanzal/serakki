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
import { vi } from "vitest";
import { RendererCommandRuntime } from "~/application-runtime/atom/RendererCommandRuntime";
import { MyStudioHome } from "~/my/ui/MyStudioHome";
import { MyStudioNew } from "~/my/ui/MyStudioNew";
import { MyAuthContext } from "~/my/ui/MyAuthContext";
import { createMemoryProjectRepositoryFx } from "~/project-authoring/fx/createMemoryProjectRepositoryFx";
import { createFreshProjectFx } from "~/project-authoring/fx/createFreshProjectFx";
import { loadProjectCatalogFx } from "~/project-authoring/fx/loadProjectCatalogFx";
import { ProjectRepositoryError } from "~/project-authoring/error/ProjectRepositoryError";
import { ProjectRepository } from "~/project-authoring/service/ProjectRepository";
import { UnavailableStudioProjectRepository } from "~test/support/createTestRendererRuntime";
import { TranslationTestProvider } from "~test/support/TranslationTestProvider";

let repository: ProjectRepository.Service = UnavailableStudioProjectRepository;

// One document host is installed for this suite; each visit gets a fresh repository and registry.
export const studioFixtureLayer = Layer.succeed(ProjectRepository, {
	...UnavailableStudioProjectRepository,
	readProjectFx: (id: string) => Effect.suspend(() => repository.readProjectFx(id)),
	listProjectsFx: Effect.suspend(() => repository.listProjectsFx),
	createProjectFx: (props) => Effect.suspend(() => repository.createProjectFx(props)),
	deleteProjectFx: (id) => Effect.suspend(() => repository.deleteProjectFx(id)),
}).pipe(Layer.provideMerge(Reactivity.layer));

export async function mountStudioFn(path = "/my/studio/new", projectIds: readonly string[] = []) {
	const memory = Effect.runSync(
		createMemoryProjectRepositoryFx({
			projects: [],
		}),
	);
	for (const projectId of projectIds)
		await Effect.runPromise(
			createFreshProjectFx(projectId).pipe(Effect.provideService(ProjectRepository, memory)),
		);
	const control: {
		listFails: boolean;
		failAfterCreate: boolean;
		failAfterDelete: boolean;
		beforeCreateFx: Effect.Effect<void, ProjectRepositoryError>;
		beforeDeleteFx: Effect.Effect<void, ProjectRepositoryError>;
	} = {
		listFails: false,
		failAfterCreate: false,
		failAfterDelete: false,
		beforeCreateFx: Effect.void,
		beforeDeleteFx: Effect.void,
	};
	const creates = vi.fn<(id: string) => void>();
	const deletes = vi.fn<(id: string) => void>();
	repository = {
		...memory,
		listProjectsFx: Effect.suspend(() =>
			control.listFails
				? Effect.fail(
						new ProjectRepositoryError({
							operation: "list-projects",
							message: "Listing failed",
						}),
					)
				: memory.listProjectsFx,
		),
		createProjectFx: (props) =>
			Effect.suspend(() => {
				creates(props.config.meta.id);
				return control.beforeCreateFx.pipe(
					Effect.andThen(memory.createProjectFx(props)),
					Effect.tap(() =>
						Effect.sync(() => {
							control.listFails = control.failAfterCreate;
						}),
					),
				);
			}),
		deleteProjectFx: (projectId) =>
			Effect.suspend(() => {
				deletes(projectId);
				return control.beforeDeleteFx.pipe(
					Effect.andThen(memory.deleteProjectFx(projectId)),
					Effect.tap(() =>
						Effect.sync(() => {
							control.listFails = control.failAfterDelete;
						}),
					),
				);
			}),
	};
	const registry = AtomRegistry.make({
		initialValues: [
			[
				RendererCommandRuntime.layer,
				studioFixtureLayer,
			],
		],
		scheduleTask,
	});
	const parent = createRootRoute();
	const loadFn = () =>
		Effect.runPromise(
			loadProjectCatalogFx.pipe(Effect.provideService(AtomRegistry.AtomRegistry, registry)),
		);
	const home = createRoute({
		getParentRoute: () => parent,
		path: "/my/studio/home",
		loader: loadFn,
		component: MyStudioHome,
	});
	const create = createRoute({
		getParentRoute: () => parent,
		path: "/my/studio/new",
		loader: loadFn,
		component: MyStudioNew,
	});
	const project = createRoute({
		getParentRoute: () => parent,
		path: "/my/studio/$projectId/items/list",
	});
	const games = createRoute({
		getParentRoute: () => parent,
		path: "/my/hub",
		component: () => null,
	});
	const router = createRouter({
		routeTree: parent.addChildren([
			home,
			create,
			project,
			games,
		]),
		history: createMemoryHistory({
			initialEntries: [
				path,
			],
		}),
		defaultPendingMs: 0,
		defaultPendingMinMs: 0,
	});
	const container = document.createElement("div");
	document.body.append(container);
	const root = createRoot(container);
	await act(async () => {
		await router.load();
		root.render(
			<RegistryContext value={registry}>
				<MyAuthContext
					value={{
						user: {
							id: "studio-owner",
							email: "studio@example.test",
						},
						fetchFn: fetch,
						isRevokedFn: () => false,
						signOutFx: Effect.void,
					}}
				>
					<TranslationTestProvider>
						<RouterProvider router={router} />
					</TranslationTestProvider>
				</MyAuthContext>
			</RegistryContext>,
		);
	});
	return {
		container,
		router,
		registry,
		memory,
		control,
		creates,
		deletes,
		readFormFn() {
			const form = container.querySelector('[data-ui="MyStudioNewForm"]');
			if (!(form instanceof HTMLFormElement)) throw new Error("Create form missing.");
			return form;
		},
		readInputFn() {
			const input = container.querySelector('input[name="projectId"]');
			if (!(input instanceof HTMLInputElement)) throw new Error("Project ID missing.");
			return input;
		},
		async fillProjectIdFn(value: string) {
			const input = this.readInputFn();
			const setter = Object.getOwnPropertyDescriptor(
				HTMLInputElement.prototype,
				"value",
			)?.set;
			await act(async () => {
				setter?.call(input, value);
				input.dispatchEvent(
					new Event("input", {
						bubbles: true,
					}),
				);
			});
		},
		async closeFn() {
			await act(async () => root.unmount());
			registry.dispose();
			router.history.destroy();
			container.remove();
		},
	};
}
