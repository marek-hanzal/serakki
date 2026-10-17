import { readTestRendererApiFn } from "~test/support/readTestRendererApiFn";
import type { EditorProjectTransfer as EditorProjectTransferContext } from "~/project-authoring/service/EditorProjectTransfer";
import type { EditorProjectDirectories as EditorProjectDirectoriesContext } from "~/project-authoring/service/EditorProjectDirectories";
// @vitest-environment jsdom

import { RegistryContext, scheduleTask } from "@effect/atom-react";
import { Effect as EffectModule } from "effect";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";
import { act, createElement, Fragment } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";

import { ProjectRepositoryError } from "~/project-authoring/error/ProjectRepositoryError";
import { ProjectCatalogCommandAtom } from "~/project-authoring/atom/ProjectCatalogCommandAtom";
import { useProjectCatalogActions } from "~/project-authoring/ui/useProjectCatalogActions";
import type { EditorProjectHost as EditorProjectHostContext } from "~/project-authoring/service/EditorProjectHost";
import type { ProjectRepository as ProjectRepositoryContext } from "~/project-authoring/service/ProjectRepository";

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);

const deletion = vi.hoisted(() => ({
	run: vi.fn(),
	readFx: vi.fn<() => EffectModule.Effect<readonly [], ProjectRepositoryError>>(),
}));
vi.mock("~/application-runtime/service/RendererRuntime", async () => {
	const { Effect } = await import("effect");
	const { ProjectRepository } = await import("~/project-authoring/service/ProjectRepository");
	const { ProjectRepositoryError } = await import(
		"~/project-authoring/error/ProjectRepositoryError"
	);
	const { EditorProjectHost } = await import("~/project-authoring/service/EditorProjectHost");
	const { createTestEditorProjectHostFx } = await import(
		"~test/support/fx/createTestEditorProjectHostFx"
	);
	const host = Effect.runSync(
		createTestEditorProjectHostFx(() => readTestRendererApiFn().editor),
	);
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
	const transfer = Effect.runSync(
		createElectronEditorProjectTransferFx(() => readTestRendererApiFn().editor),
	);
	const directories = Effect.runSync(
		createTestEditorProjectDirectoriesFx(() => readTestRendererApiFn().editor),
	);

	const { UnavailableEditorProjectRepository } = await import(
		"~test/support/createTestRendererRuntime"
	);
	const repository = {
		...UnavailableEditorProjectRepository,
		listProjectsFx: Effect.suspend(() => deletion.readFx()),
		deleteProjectFx: (projectId: string) =>
			Effect.try({
				try: () => deletion.run(projectId),
				catch: (cause) =>
					new ProjectRepositoryError({
						operation: "delete-project",
						message: "Second delete failed",
						cause,
					}),
			}),
	};
	return {
		RendererRuntime: {
			runAtomCommandFx: <A, E, R>(effect: import("effect").Effect.Effect<A, E, R>) => effect,
			contextEffect: Effect.context<
				| ProjectRepositoryContext
				| EditorProjectHostContext
				| EditorProjectTransferContext
				| EditorProjectDirectoriesContext
			>().pipe(
				Effect.provideService(ProjectRepository, repository),
				Effect.provideService(EditorProjectHost, host),
				Effect.provideService(EditorProjectTransfer, transfer),
				Effect.provideService(EditorProjectDirectories, directories),
			),
			runSync: (
				effect: EffectModule.Effect<
					unknown,
					unknown,
					| ProjectRepositoryContext
					| EditorProjectHostContext
					| EditorProjectTransferContext
					| EditorProjectDirectoriesContext
				>,
			) =>
				Effect.runSync(
					effect.pipe(
						Effect.provideService(ProjectRepository, repository),
						Effect.provideService(EditorProjectHost, host),
						Effect.provideService(EditorProjectTransfer, transfer),
						Effect.provideService(EditorProjectDirectories, directories),
					),
				),
		},
	};
});

vi.mock("~/project-authoring/fx/createFreshProjectFx", async () => {
	const { Effect } = await import("effect");
	return {
		createFreshProjectFx: () => Effect.die("Unexpected create."),
	};
});

const registries: AtomRegistry.AtomRegistry[] = [];
const roots: Array<ReturnType<typeof createRoot>> = [];

afterEach(async () => {
	await act(async () => {
		for (const root of roots.splice(0)) root.unmount();
	});
	for (const registry of registries.splice(0)) registry.dispose();
	deletion.run.mockReset();
	deletion.readFx.mockReset();
	vi.unstubAllGlobals();
	document.body.replaceChildren();
});

describe("editor project deletion lifecycle", () => {
	it.each([
		"delete",
		"dismiss",
	] as const)(
		"keeps a committed %s final when Recent refresh fails and retries only refresh",
		async (mode) => {
			vi.stubGlobal("serakki", {
				editor: {
					dismissInvalidProjectFn: async (root: string) => {
						try {
							deletion.run(root);
							return {
								type: "success",
								value: undefined,
							};
						} catch {
							return {
								type: "failure",
								error: {
									operation: "dismiss-invalid-project",
									message: "Second dismissal failed",
								},
							};
						}
					},
				},
			});
			const refreshFailure = new ProjectRepositoryError({
				operation: "list-projects",
				message: "Recent loader failed",
			});
			deletion.run
				.mockImplementationOnce(() => undefined)
				.mockImplementationOnce(() => {
					throw new Error("Second delete failed");
				});
			deletion.readFx
				.mockReturnValueOnce(EffectModule.succeed([]))
				.mockReturnValueOnce(EffectModule.fail(refreshFailure))
				.mockReturnValue(EffectModule.succeed([]));
			const registry = AtomRegistry.make({
				defaultIdleTTL: 400,
				scheduleTask,
			});
			registries.push(registry);
			registry.mount(ProjectCatalogCommandAtom);

			const Probe = () => {
				const actions = useProjectCatalogActions();
				const projectHidden =
					mode === "delete"
						? actions.deletedProjectIds.has("project-one")
						: actions.dismissedProjectRoots.has("/projects/one");
				return createElement(
					Fragment,
					null,
					createElement(
						"button",
						{
							id: "delete-project",
							onClick: () =>
								mode === "delete"
									? actions.deleteProjectFn("project-one")
									: actions.dismissInvalidProjectFn?.("/projects/one"),
							type: "button",
						},
						"Delete",
					),
					createElement(
						"button",
						{
							id: "delete-second-project",
							onClick: () =>
								mode === "delete"
									? actions.deleteProjectFn("project-two")
									: actions.dismissInvalidProjectFn?.("/projects/two"),
							type: "button",
						},
						"Delete second",
					),
					createElement(
						"button",
						{
							disabled: actions.refreshingProjects,
							id: "refresh-projects",
							onClick: () => void actions.refreshProjectsFn(),
							type: "button",
						},
						"Refresh",
					),
					createElement(
						"output",
						null,
						[
							actions.active ?? "idle",
							projectHidden ? "hidden" : "visible",
							actions.projectRefreshError === undefined ? "clean" : "refresh-error",
							actions.error === undefined ? "command-clean" : "command-error",
						].join("|"),
					),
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

			await vi.waitFor(() =>
				expect(container.querySelector("output")?.textContent).toBe(
					"idle|visible|clean|command-clean",
				),
			);
			await vi.waitFor(() =>
				expect(
					container.querySelector<HTMLButtonElement>("#refresh-projects")?.disabled,
				).toBe(false),
			);
			const deleteButton = container.querySelector("#delete-project");
			if (!(deleteButton instanceof HTMLButtonElement)) throw new Error("Delete missing.");
			await act(async () => deleteButton.click());
			await vi.waitFor(() =>
				expect(container.querySelector("output")?.textContent).toBe(
					"idle|hidden|refresh-error|command-clean",
				),
			);
			expect(deletion.run).toHaveBeenCalledOnce();
			expect(deletion.run).toHaveBeenCalledWith(
				mode === "delete" ? "project-one" : "/projects/one",
			);
			expect(deletion.readFx).toHaveBeenCalledTimes(2);
			await act(async () => root.render(null));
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
			expect(container.querySelector("output")?.textContent).toBe(
				"idle|hidden|refresh-error|command-clean",
			);
			const deleteSecondButton = container.querySelector("#delete-second-project");
			if (!(deleteSecondButton instanceof HTMLButtonElement))
				throw new Error("Second delete missing.");
			await act(async () => deleteSecondButton.click());
			await vi.waitFor(() =>
				expect(container.querySelector("output")?.textContent).toBe(
					"idle|hidden|refresh-error|command-error",
				),
			);
			expect(deletion.run).toHaveBeenCalledTimes(2);
			expect(deletion.run).toHaveBeenLastCalledWith(
				mode === "delete" ? "project-two" : "/projects/two",
			);
			expect(deletion.readFx).toHaveBeenCalledTimes(2);

			const refreshButton = container.querySelector("#refresh-projects");
			if (!(refreshButton instanceof HTMLButtonElement)) throw new Error("Refresh missing.");
			await act(async () => refreshButton.click());
			await vi.waitFor(() =>
				expect(container.querySelector("output")?.textContent).toBe(
					"idle|visible|clean|command-error",
				),
			);
			expect(deletion.readFx).toHaveBeenCalledTimes(3);
			expect(deletion.run).toHaveBeenCalledTimes(2);
		},
	);
});
