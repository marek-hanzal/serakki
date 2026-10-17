import { readTestRendererApiFn } from "~test/support/readTestRendererApiFn";
// @vitest-environment jsdom

import { RegistryContext, scheduleTask } from "@effect/atom-react";
import { Cause, Effect as EffectModule, type Context as ContextModule } from "effect";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ProjectCatalogCommandAtom } from "~/project-authoring/atom/ProjectCatalogCommandAtom";
import { ProjectRepositoryError } from "~/project-authoring/error/ProjectRepositoryError";
import { ProjectCatalogAtom } from "~/project-authoring/atom/ProjectCatalogAtom";
import { useProjectCatalogActions } from "~/project-authoring/ui/useProjectCatalogActions";

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);

const capabilities = vi.hoisted(
	(): {
		mode: "native" | "absent" | "export-only";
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

vi.mock("~/application-runtime/service/RendererRuntime", async () => {
	const { Context, Effect } = await import("effect");
	const { ProjectRepository } = await import("~/project-authoring/service/ProjectRepository");
	const { EditorProjectTransfer } = await import(
		"~/project-authoring/service/EditorProjectTransfer"
	);
	const { EditorProjectDirectories } = await import(
		"~/project-authoring/service/EditorProjectDirectories"
	);
	const { createElectronEditorProjectTransferFx } = await import(
		"~/project-authoring/fx/createElectronEditorProjectTransferFx"
	);
	const { createTestEditorProjectDirectoriesFx } = await import(
		"~test/support/fx/createTestEditorProjectDirectoriesFx"
	);
	const { UnavailableEditorProjectRepository } = await import(
		"~test/support/createTestRendererRuntime"
	);
	const repository = {
		...UnavailableEditorProjectRepository,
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
		createElectronEditorProjectTransferFx(() => readTestRendererApiFn().editor),
	);
	const directories = Effect.runSync(
		createTestEditorProjectDirectoriesFx(() => readTestRendererApiFn().editor),
	);
	const readContextFn = (): ContextModule.Context<never> => {
		const core = Context.make(ProjectRepository, repository);
		if (capabilities.mode === "absent") return core;
		if (capabilities.mode === "export-only")
			return Context.add(core, EditorProjectTransfer, {
				exportJsonDirectoryFx: () => Effect.succeed(null),
			});
		return core.pipe(
			Context.add(EditorProjectTransfer, transfer),
			Context.add(EditorProjectDirectories, directories),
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

vi.mock("~/project-authoring/fx/createFreshProjectFx", async () => {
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
					createElement(Probe),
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
		"create",
		"import-json",
	] as const)(
		"settles %s and its actual repository reread after the initiating UI retires",
		async (action) => {
			vi.stubGlobal("serakki", {
				editor: {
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
			await act(async () =>
				action === "create"
					? retiredActions.createProjectFn("created")
					: retiredActions.importJsonDirectoryFn?.(),
			);
			await vi.waitFor(() => expect(capabilities.readFn).toHaveBeenCalledTimes(2));
			expect(view.readFn().active).toBe(action);
			await view.unmountFn();
			retiredActions.deleteProjectFn("retired");
			expect(capabilities.deleted).toEqual([]);
			settleFn?.();
			const settled = await waitForSettlement(registry);
			expect(AsyncResult.isSuccess(settled.result)).toBe(true);
			await view.mountFn();
			expect(view.readFn().completedIdentity).toBe(settled.request?.identity);
			retiredActions.deleteProjectFn("still-retired");
			expect(capabilities.deleted).toEqual([]);
		},
	);

	it("keeps pure interruption terminal and closed through remount and refresh attempts", async () => {
		const registry = await makeRegistry();
		capabilities.deleteFx = EffectModule.interrupt;
		const view = await mountActions(registry);
		await act(async () => view.readFn().deleteProjectFn("interrupted"));
		const settled = await waitForSettlement(registry);
		expect(
			AsyncResult.isFailure(settled.result) && Cause.hasInterruptsOnly(settled.result.cause),
		).toBe(true);
		expect(view.readFn().active).toBe("delete-project");
		expect(view.readFn().blocked).toBe(true);
		expect(view.readFn().error).toBeUndefined();
		await view.unmountFn();
		await view.mountFn();
		await act(async () => {
			view.readFn().deleteProjectFn("blocked");
			view.readFn().refreshProjectsFn();
		});
		expect(view.readFn().active).toBe("delete-project");
		expect(view.readFn().readBlockedFn()).toBe(true);
		expect(capabilities.deleted).toEqual([
			"interrupted",
		]);
		expect(capabilities.readFn).toHaveBeenCalledOnce();
	});

	it.each([
		Cause.die(new Error("Catalog deletion defect")),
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
	it("keeps canonical create/delete commands and hides unavailable host actions", async () => {
		capabilities.mode = "absent";
		const registry = await makeRegistry();
		const view = await mountActions(registry);
		expect(view.readFn().importJsonDirectoryFn).toBeUndefined();
		expect(view.readFn().openProjectFolderFn).toBeUndefined();
		expect(view.readFn().dismissInvalidProjectFn).toBeUndefined();
		await act(async () => view.readFn().createProjectFn("without-native-host"));
		await waitForSettlement(registry);
		await act(async () => view.readFn().deleteProjectFn("without-native-host"));
		await waitForSettlement(registry);
		expect(capabilities.deleted).toEqual([
			"without-native-host",
		]);
		expect(capabilities.readFn).toHaveBeenCalledTimes(3);
	});

	it.each([
		"absent",
		"export-only",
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
						_tag: "EditorProjectRepositoryError",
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
