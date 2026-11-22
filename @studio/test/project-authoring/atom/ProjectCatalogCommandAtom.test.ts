// @vitest-environment jsdom
// long-file: 372 lines; one ProjectCatalogCommandAtom admission suite whose hoisted capability mock, runtime mock and registry harness serve all its command scenarios.
import { readTestRendererApiFn } from "~test/support/readTestRendererApiFn";

import { RegistryContext, scheduleTask } from "@effect/atom-react";
import {
	createMemoryHistory,
	createRootRoute,
	createRouter,
	RouterProvider,
} from "@tanstack/react-router";
import { Cause, Effect as EffectModule, type Context as ContextModule } from "effect";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ProjectCatalogCommandAtom } from "~studio/project-authoring/atom/ProjectCatalogCommandAtom";
import { ProjectRepositoryError } from "~studio/project-authoring/error/ProjectRepositoryError";
import { ProjectCatalogAtom } from "~studio/project-authoring/atom/ProjectCatalogAtom";
import { useProjectCatalogActions } from "~studio/project-authoring/ui/useProjectCatalogActions";

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);

const capabilities = vi.hoisted(
	(): {
		mode: "native" | "absent";
		deleted: string[];
		readFx?: EffectModule.Effect<readonly [], ProjectRepositoryError>;
		deleteFx?: EffectModule.Effect<void, ProjectRepositoryError>;
		readFn: () => void;
	} => ({
		mode: "native",
		deleted: [],
		readFn: vi.fn(),
	}),
);

vi.mock("~/renderer/service/RendererRuntime", async () => {
	const { Context, Effect } = await import("effect");
	const { ProjectRepository } = await import(
		"~studio/project-authoring/service/ProjectRepository"
	);
	const { StudioProjectTransfer } = await import(
		"~studio/project-authoring/service/StudioProjectTransfer"
	);
	const { StudioProjectDirectories } = await import(
		"~studio/project-authoring/service/StudioProjectDirectories"
	);
	const { createElectronStudioProjectTransferFx } = await import(
		"~studio/project-authoring/fx/createElectronStudioProjectTransferFx"
	);
	const { createTestStudioProjectDirectoriesFx } = await import(
		"~test/support/fx/createTestStudioProjectDirectoriesFx"
	);
	const { UnavailableStudioProjectRepository } = await import(
		"~test/support/layer/TestRendererLayer"
	);
	const repository = {
		...UnavailableStudioProjectRepository,
		listProjectsFx: Effect.suspend(() => {
			capabilities.readFn();
			return capabilities.readFx ?? Effect.succeed<readonly []>([]);
		}),
		deleteProjectFx: (id: string) =>
			Effect.suspend(() => {
				capabilities.deleted.push(id);
				return capabilities.deleteFx ?? Effect.void;
			}),
	};
	const transfer = Effect.runSync(
		createElectronStudioProjectTransferFx(() => readTestRendererApiFn().studio),
	);
	const directories = Effect.runSync(
		createTestStudioProjectDirectoriesFx(() => readTestRendererApiFn().studio),
	);
	const readContextFn = (): ContextModule.Context<never> => {
		const core = Context.make(ProjectRepository, repository);
		if (capabilities.mode === "absent") return core;
		return core.pipe(
			Context.add(StudioProjectTransfer, transfer),
			Context.add(StudioProjectDirectories, directories),
		);
	};
	return {
		RendererRuntime: {
			runAtomCommandFx: <A, E, R>(effect: import("effect").Effect.Effect<A, E, R>) => effect,
			contextEffect: Effect.sync(readContextFn),
			runSync: (effect: EffectModule.Effect<unknown, unknown>) =>
				Effect.runSync(Effect.provide(effect, readContextFn())),
		},
	};
});

vi.mock("~studio/project-authoring/fx/createFreshProjectFx", async () => {
	const { Effect } = await import("effect");
	return {
		createFreshProjectFx: (projectId: string) =>
			Effect.succeed({
				projectId,
				title: "Created",
				version: {
					major: 1,
					minor: 0,
				},
				createdAtMs: 1,
				updatedAtMs: 1,
			}),
	};
});

const registries: AtomRegistry.AtomRegistry[] = [];
const roots: Array<ReturnType<typeof createRoot>> = [];

beforeEach(() => {
	capabilities.mode = "native";
	capabilities.readFx = undefined;
	capabilities.deleteFx = undefined;
	capabilities.deleted.length = 0;
	vi.mocked(capabilities.readFn).mockClear();
});
const makeRegistry = async () => {
	const registry = AtomRegistry.make({
		defaultIdleTTL: 400,
		scheduleTask,
	});
	registries.push(registry);
	registry.get(ProjectCatalogCommandAtom);
	await vi.waitFor(() =>
		expect(
			AsyncResult.isSuccess(registry.get(ProjectCatalogAtom)) &&
				!registry.get(ProjectCatalogAtom).waiting,
		).toBe(true),
	);
	return registry;
};
const waitForSettlement = async (registry: AtomRegistry.AtomRegistry) => {
	await vi.waitFor(() =>
		expect(registry.get(ProjectCatalogCommandAtom).result.waiting).toBe(false),
	);
	return registry.get(ProjectCatalogCommandAtom);
};
const mountActions = async (registry: AtomRegistry.AtomRegistry) => {
	let actions: ReturnType<typeof useProjectCatalogActions> | undefined;
	const Probe = () => {
		actions = useProjectCatalogActions();
		return null;
	};
	const router = createRouter({
		routeTree: createRootRoute({
			component: Probe,
		}),
		history: createMemoryHistory(),
	});
	await router.load();
	const root = createRoot(document.createElement("div"));
	roots.push(root);
	const mountFn = () =>
		act(async () =>
			root.render(
				createElement(
					RegistryContext.Provider,
					{
						value: registry,
					},
					createElement(RouterProvider, {
						router,
					}),
				),
			),
		);
	await mountFn();
	const readFn = () => {
		if (actions === undefined) throw new Error("Missing catalog actions.");
		return actions;
	};
	return {
		root,
		mountFn,
		readFn,
		unmountFn: () => act(async () => root.render(null)),
	};
};

afterEach(async () => {
	await act(async () => {
		for (const root of roots.splice(0)) root.unmount();
	});
	for (const registry of registries.splice(0)) registry.dispose();
	vi.unstubAllGlobals();
	document.body.replaceChildren();
});

describe("ProjectCatalogCommandAtom", () => {
	it("keeps a synchronous mutation and reread claimed for the entire admitting tick", async () => {
		const registry = await makeRegistry();
		const identity = {};
		registry.set(ProjectCatalogCommandAtom, {
			action: "create",
			projectId: "created",
			identity,
		});
		registry.set(ProjectCatalogCommandAtom, {
			action: "delete-project",
			projectId: "ignored",
		});
		registry.set(ProjectCatalogCommandAtom, {
			action: "refresh",
		});
		expect(registry.get(ProjectCatalogCommandAtom).request?.identity).toBe(identity);
		expect(registry.get(ProjectCatalogCommandAtom).result.waiting).toBe(true);
		expect(capabilities.deleted).toEqual([]);
		expect(capabilities.readFn).toHaveBeenCalledTimes(2);
		const settled = await waitForSettlement(registry);
		expect(AsyncResult.isSuccess(settled.result) && settled.result.value).toBe(identity);
		registry.set(ProjectCatalogCommandAtom, {
			action: "delete-project",
			projectId: "next",
		});
		await waitForSettlement(registry);
		expect(capabilities.deleted).toEqual([
			"next",
		]);
		expect(capabilities.readFn).toHaveBeenCalledTimes(3);
	});

	it.each([
		"import-json",
	] as const)(
		"settles %s and its actual repository reread after the initiating UI retires",
		async (action) => {
			vi.stubGlobal("serakkiStudio", {
				studio: {
					importJsonDirectoryFn: async () => ({
						type: "success",
						value: {
							projectId: "created",
							title: "Imported",
							version: {
								major: 1,
								minor: 0,
							},
							createdAtMs: 1,
							updatedAtMs: 1,
						},
					}),
				},
			});
			const registry = await makeRegistry();
			let settleFn: (() => void) | undefined;
			capabilities.readFx = EffectModule.promise(
				() =>
					new Promise<readonly []>((resolveFn) => {
						settleFn = () => resolveFn([]);
					}),
			);
			const view = await mountActions(registry);
			const retiredActions = view.readFn();
			await act(async () => retiredActions.importJsonDirectoryFn?.());
			await vi.waitFor(() => expect(capabilities.readFn).toHaveBeenCalledTimes(2));
			expect(registry.get(ProjectCatalogCommandAtom).request?.command.action).toBe(action);
			expect(view.readFn().blocked).toBe(true);
			await view.unmountFn();
			settleFn?.();
			const settled = await waitForSettlement(registry);
			expect(AsyncResult.isSuccess(settled.result)).toBe(true);
			await view.mountFn();
			expect(view.readFn().blocked).toBe(false);
			retiredActions.refreshFn();
			expect(capabilities.readFn).toHaveBeenCalledTimes(2);
		},
	);

	it("keeps pure interruption terminal and closed through remount and refresh attempts", async () => {
		const registry = await makeRegistry();
		capabilities.deleteFx = EffectModule.interrupt;
		const view = await mountActions(registry);
		await act(async () =>
			registry.set(ProjectCatalogCommandAtom, {
				action: "delete-project",
				projectId: "interrupted",
			}),
		);
		const settled = await waitForSettlement(registry);
		expect(
			AsyncResult.isFailure(settled.result) && Cause.hasInterruptsOnly(settled.result.cause),
		).toBe(true);
		expect(view.readFn().blocked).toBe(true);
		expect(view.readFn().errors[0]).toBeUndefined();
		await view.unmountFn();
		await view.mountFn();
		await act(async () => {
			registry.set(ProjectCatalogCommandAtom, {
				action: "delete-project",
				projectId: "blocked",
			});
			view.readFn().refreshFn();
		});
		expect(view.readFn().blocked).toBe(true);
		expect(view.readFn().readBlockedFn()).toBe(true);
		expect(capabilities.deleted).toEqual([
			"interrupted",
		]);
		expect(capabilities.readFn).toHaveBeenCalledOnce();
	});

	it.each([
		Cause.combine(
			Cause.fail(
				new ProjectRepositoryError({
					operation: "delete-project",
					message: "Expected rejection",
				}),
			),
			Cause.die("Publication defect"),
		),
	])("preserves the full fatal Cause and rejects subsequent commands %#", async (cause) => {
		const registry = await makeRegistry();
		capabilities.deleteFx = EffectModule.failCause(cause);
		registry.set(ProjectCatalogCommandAtom, {
			action: "delete-project",
			projectId: "failed",
		});
		const settled = await waitForSettlement(registry);
		expect(AsyncResult.isFailure(settled.result) && settled.result.cause).toBe(cause);
		registry.set(ProjectCatalogCommandAtom, {
			action: "delete-project",
			projectId: "blocked",
		});
		registry.set(ProjectCatalogCommandAtom, {
			action: "refresh",
		});
		expect(capabilities.deleted).toEqual([
			"failed",
		]);
		expect(capabilities.readFn).toHaveBeenCalledOnce();
	});
});

describe("optional project host admission", () => {
	it.each([
		"absent",
	] as const)(
		"rejects forced import with a typed failure and permits a later command (%s)",
		async (mode) => {
			capabilities.mode = mode;
			const registry = await makeRegistry();
			registry.set(ProjectCatalogCommandAtom, {
				action: "import-json",
			});
			const settled = await waitForSettlement(registry);
			expect(
				AsyncResult.isFailure(settled.result) && Cause.findError(settled.result.cause),
			).toEqual(
				expect.objectContaining({
					success: expect.objectContaining({
						_tag: "StudioProjectRepositoryError",
						operation: "import-json-directory",
					}),
				}),
			);
			registry.set(ProjectCatalogCommandAtom, {
				action: "delete-project",
				projectId: "still-editable",
			});
			await waitForSettlement(registry);
			expect(capabilities.deleted).toEqual([
				"still-editable",
			]);
		},
	);
});
