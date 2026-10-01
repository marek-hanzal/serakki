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
	invalidate: vi.fn(async () => undefined),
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
	const { createElectronEditorProjectDirectoriesFx } = await import(
		"~/project-authoring/fx/createElectronEditorProjectDirectoriesFx"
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
		createElectronEditorProjectTransferFx(() => window.serakki.editor),
	);
	const directories = Effect.runSync(
		createElectronEditorProjectDirectoriesFx(() => window.serakki.editor),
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
				version: "1.0",
				game: "created",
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
	navigation.invalidate.mockClear();
	navigation.navigate.mockReset();
	document.body.replaceChildren();
});

describe("ProjectCatalogCommandAtom", () => {
	it("keeps domain work and navigation settlement in one synchronous authority", async () => {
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
			action: "navigation-started",
		});
		expect(registry.get(ProjectCatalogCommandAtom)).toEqual({
			kind: "navigating",
			action: "create",
		});

		registry.set(ProjectCatalogCommandAtom, {
			action: "create",
			projectId: "ignored-while-busy",
		});
		expect(registry.get(ProjectCatalogCommandAtom)).toEqual({
			kind: "navigating",
			action: "create",
		});

		registry.set(ProjectCatalogCommandAtom, {
			action: "navigation-complete",
		});
		expect(registry.get(ProjectCatalogCommandAtom)).toEqual({
			kind: "idle",
		});
	});

	it("keeps navigation failures recoverable without a callback command payload", async () => {
		const registry = makeRegistry();
		registry.set(ProjectCatalogCommandAtom, {
			action: "create",
			projectId: "project-created",
		});
		await waitForState(registry, (state) => state.kind === "ready");
		registry.set(ProjectCatalogCommandAtom, {
			action: "navigation-started",
		});
		const error = new Error("Navigation failed");
		registry.set(ProjectCatalogCommandAtom, {
			action: "navigation-failed",
			error,
		});

		expect(registry.get(ProjectCatalogCommandAtom)).toEqual({
			kind: "error",
			error,
		});
	});

	it("settles caller-owned navigation after the game list unmounts", async () => {
		const registry = makeRegistry();
		let resolveNavigation: (() => void) | undefined;
		navigation.navigate.mockReturnValue(
			new Promise<void>((resolve) => {
				resolveNavigation = resolve;
			}),
		);
		const Probe = () => {
			const actions = useProjectCatalogActions();
			return createElement(
				"button",
				{
					onClick: () => actions.createProjectFn("project-created"),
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

		await vi.waitFor(() => expect(navigation.navigate).toHaveBeenCalledTimes(1));
		expect(navigation.navigate).toHaveBeenCalledWith({
			to: "/editor/$projectId/project/form/$sectionId",
			params: {
				projectId: "project-created",
				sectionId: "general",
			},
		});
		expect(registry.get(ProjectCatalogCommandAtom)).toEqual({
			kind: "navigating",
			action: "create",
		});

		await act(async () => root.unmount());
		roots.splice(roots.indexOf(root), 1);
		resolveNavigation?.();

		await vi.waitFor(() =>
			expect(registry.get(ProjectCatalogCommandAtom)).toEqual({
				kind: "idle",
			}),
		);
	});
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
		await vi.waitFor(() => expect(navigation.navigate).toHaveBeenCalledTimes(1));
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
