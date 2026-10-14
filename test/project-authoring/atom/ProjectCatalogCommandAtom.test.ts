import { readTestRendererApiFn } from "~test/support/readTestRendererApiFn";
// @vitest-environment jsdom

import { RegistryContext, scheduleTask } from "@effect/atom-react";
import { Effect as EffectModule, type Context as ContextModule } from "effect";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ProjectCatalogCommandAtom } from "~/project-authoring/atom/ProjectCatalogCommandAtom";
import { useProjectCatalogActions } from "~/project-authoring/ui/useProjectCatalogActions";

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);

const capabilities = vi.hoisted(
	(): {
		mode: "native" | "absent" | "export-only";
		deleted: string[];
	} => ({
		mode: "native",
		deleted: [],
	}),
);

const navigation = vi.hoisted(() => ({
	invalidate: vi.fn<() => Promise<void>>(async () => undefined),
	navigate: vi.fn(),
}));

vi.mock("@tanstack/react-router", async (importOriginal) => ({
	...(await importOriginal<typeof import("@tanstack/react-router")>()),
	useNavigate: () => navigation.navigate,
	useRouter: () => ({
		invalidate: navigation.invalidate,
	}),
}));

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
		deleteProjectFx: (id: string) =>
			Effect.sync(() => {
				capabilities.deleted.push(id);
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

const makeRegistry = () => {
	const registry = AtomRegistry.make({
		defaultIdleTTL: 400,
		scheduleTask,
	});
	registries.push(registry);
	registry.mount(ProjectCatalogCommandAtom);
	return registry;
};

const waitForState = async (
	registry: AtomRegistry.AtomRegistry,
	predicate: (state: ProjectCatalogCommandAtom.State) => boolean,
) => {
	await vi.waitFor(() => expect(predicate(registry.get(ProjectCatalogCommandAtom))).toBe(true));
	return registry.get(ProjectCatalogCommandAtom);
};

afterEach(async () => {
	await act(async () => {
		for (const root of roots.splice(0)) root.unmount();
	});
	for (const registry of registries.splice(0)) registry.dispose();
	capabilities.mode = "native";
	capabilities.deleted.length = 0;
	navigation.invalidate.mockReset().mockResolvedValue(undefined);
	vi.unstubAllGlobals();
	navigation.navigate.mockReset();
	document.body.replaceChildren();
});

describe("ProjectCatalogCommandAtom", () => {
	it("keeps domain work and catalog refresh settlement in one synchronous authority", async () => {
		const registry = makeRegistry();

		registry.set(ProjectCatalogCommandAtom, {
			action: "create",
			projectId: "project-created",
		});
		const ready = await waitForState(registry, (state) => state.kind === "ready");
		expect(ready).toMatchObject({
			kind: "ready",
			action: "create",
			project: {
				projectId: "project-created",
			},
		});

		registry.set(ProjectCatalogCommandAtom, {
			action: "refresh-started",
		});
		expect(registry.get(ProjectCatalogCommandAtom)).toEqual({
			kind: "refreshing",
			action: "create",
		});

		registry.set(ProjectCatalogCommandAtom, {
			action: "create",
			projectId: "ignored-while-busy",
		});
		expect(registry.get(ProjectCatalogCommandAtom)).toEqual({
			kind: "refreshing",
			action: "create",
		});

		registry.set(ProjectCatalogCommandAtom, {
			action: "refresh-complete",
		});
		expect(registry.get(ProjectCatalogCommandAtom)).toEqual({
			kind: "idle",
		});
	});

	it.each([
		"create",
		"import-json",
	] as const)(
		"refreshes after %s without opening Editor and settles after the list unmounts",
		async (mode) => {
			vi.stubGlobal("serakki", {
				editor: {
					importJsonDirectoryFn: async () => ({
						type: "success",
						value: {
							projectId: "project-created",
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
			const registry = makeRegistry();
			let resolveRefresh: (() => void) | undefined;
			navigation.invalidate.mockReturnValue(
				new Promise<void>((resolve) => {
					resolveRefresh = resolve;
				}),
			);
			const Probe = () => {
				const actions = useProjectCatalogActions();
				return createElement(
					"button",
					{
						onClick: () =>
							mode === "create"
								? actions.createProjectFn("project-created")
								: actions.importJsonDirectoryFn?.(),
						type: "button",
					},
					actions.active ?? "idle",
				);
			};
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
						createElement(Probe),
					),
				);
			});
			const button = container.querySelector("button");
			if (!(button instanceof HTMLButtonElement)) throw new Error("Probe button missing.");
			await act(async () => button.click());

			await vi.waitFor(() => expect(navigation.invalidate).toHaveBeenCalledTimes(1));
			expect(navigation.navigate).not.toHaveBeenCalled();
			expect(registry.get(ProjectCatalogCommandAtom)).toEqual({
				kind: "refreshing",
				action: mode,
			});

			await act(async () => root.unmount());
			roots.splice(roots.indexOf(root), 1);
			resolveRefresh?.();

			await vi.waitFor(() =>
				expect(registry.get(ProjectCatalogCommandAtom)).toEqual({
					kind: "idle",
				}),
			);
		},
	);
});

describe("optional project host admission", () => {
	it("keeps canonical create/delete commands and hides unavailable host actions", async () => {
		capabilities.mode = "absent";
		navigation.navigate.mockResolvedValue(undefined);
		const registry = makeRegistry();
		let actions: ReturnType<typeof useProjectCatalogActions> | undefined;
		const Probe = () => {
			actions = useProjectCatalogActions();
			return null;
		};
		const root = createRoot(document.createElement("div"));
		roots.push(root);
		await act(async () =>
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
		expect(actions?.importJsonDirectoryFn).toBeUndefined();
		expect(actions?.openProjectFolderFn).toBeUndefined();
		expect(actions?.dismissInvalidProjectFn).toBeUndefined();
		await act(async () => actions?.createProjectFn("without-native-host"));
		await vi.waitFor(() => expect(navigation.invalidate).toHaveBeenCalledTimes(1));
		expect(navigation.navigate).not.toHaveBeenCalled();
		await vi.waitFor(() => expect(registry.get(ProjectCatalogCommandAtom).kind).toBe("idle"));
		await act(async () => actions?.deleteProjectFn("without-native-host"));
		await vi.waitFor(() =>
			expect(capabilities.deleted).toEqual([
				"without-native-host",
			]),
		);
		await vi.waitFor(() => expect(registry.get(ProjectCatalogCommandAtom).kind).toBe("idle"));
	});

	it.each([
		"absent",
		"export-only",
	] as const)("settles forced import without admitting a missing method (%s)", async (mode) => {
		capabilities.mode = mode;
		const registry = makeRegistry();
		registry.set(ProjectCatalogCommandAtom, {
			action: "import-json",
		});
		const result = await waitForState(registry, (state) => state.kind === "error");
		expect(result).toMatchObject({
			kind: "error",
			error: {
				_tag: "EditorProjectRepositoryError",
				operation: "import-json-directory",
			},
		});
		registry.set(ProjectCatalogCommandAtom, {
			action: "delete-project",
			projectId: "still-editable",
		});
		await waitForState(registry, (state) => state.kind === "ready");
		expect(capabilities.deleted).toEqual([
			"still-editable",
		]);
	});
});
