// @vitest-environment jsdom

import { RegistryContext, scheduleTask } from "@effect/atom-react";
import { Effect } from "effect";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";

import { EditorPersistenceStatusAtom } from "~/authoring-session/atom/EditorPersistenceStatusAtom";
import { EditorPersistenceStatus } from "~/authoring-shell/ui/EditorPersistenceStatus";
import type { ProjectPersistenceStatusSchema } from "~/project-authoring/schema/ProjectPersistenceStatusSchema";
import type { ProjectRepository as ProjectRepositoryContext } from "~/project-authoring/service/ProjectRepository";

const source = vi.hoisted(() => ({
	readFx: vi.fn<(projectId: string) => Effect.Effect<ProjectPersistenceStatusSchema.Type>>(),
}));
vi.mock("~/application-runtime/service/RendererRuntime", async () => {
	const { Effect } = await import("effect");
	const { ProjectRepository } = await import("~/project-authoring/service/ProjectRepository");
	const { UnavailableEditorProjectRepository } = await import(
		"~test/support/createTestRendererRuntime"
	);
	return {
		RendererRuntime: {
			runAtomCommandFx: <A, E, R>(effect: Effect.Effect<A, E, R>) => effect,
			contextEffect: Effect.context<ProjectRepositoryContext>().pipe(
				Effect.provideService(ProjectRepository, {
					...UnavailableEditorProjectRepository,
					readPersistenceStatusFx: (projectId) =>
						Effect.suspend(() => source.readFx(projectId)),
				}),
			),
		},
	};
});

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);
const roots: Array<ReturnType<typeof createRoot>> = [];
const registries: Array<AtomRegistry.AtomRegistry> = [];
afterEach(async () => {
	await act(async () => {
		for (const root of roots.splice(0)) root.unmount();
	});
	for (const registry of registries.splice(0)) registry.dispose();
	source.readFx.mockReset();
	document.body.replaceChildren();
});

const mountFn = () => {
	const registry = AtomRegistry.make({
		scheduleTask,
	});
	registries.push(registry);
	const container = document.createElement("div");
	document.body.append(container);
	const root = createRoot(container);
	roots.push(root);
	return {
		container,
		registry,
		renderFn: (projectId: string) =>
			act(async () => {
				root.render(
					createElement(
						RegistryContext.Provider,
						{
							value: registry,
						},
						createElement(EditorPersistenceStatus, {
							projectId,
						}),
					),
				);
			}),
	};
};

const readIndicatorFn = (container: HTMLElement) =>
	container.querySelector('[data-ui="EditorPersistenceStatus"]');

it("publishes an autosave failure independently of form settlement and clears it only after a later repository status", async () => {
	let status: ProjectPersistenceStatusSchema.Type = {
		pending: true,
	};
	source.readFx.mockImplementation(() => Effect.sync(() => status));
	const { container, registry, renderFn } = mountFn();
	await renderFn("first");
	await vi.waitFor(() =>
		expect(readIndicatorFn(container)?.getAttribute("data-ui-pending")).toBe("true"),
	);
	status = {
		pending: true,
		error: "Storage rejected the snapshot.",
	};
	await act(async () => registry.refresh(EditorPersistenceStatusAtom("first")));
	await vi.waitFor(() =>
		expect(readIndicatorFn(container)?.getAttribute("data-ui-error")).toBe("true"),
	);
	status = {
		pending: false,
	};
	await act(async () => registry.refresh(EditorPersistenceStatusAtom("first")));
	await vi.waitFor(() => {
		expect(readIndicatorFn(container)?.getAttribute("data-ui-error")).toBe("false");
		expect(readIndicatorFn(container)?.getAttribute("data-ui-pending")).toBe("false");
	});
	expect(source.readFx).toHaveBeenCalledWith("first");
});

it("retires the old project's status read before a late result can contaminate its successor", async () => {
	let interrupted = false;
	let completeOldFn: () => void = () => undefined;
	source.readFx.mockImplementation((projectId) =>
		projectId === "first"
			? Effect.callback((resumeFn) => {
					completeOldFn = () =>
						resumeFn(
							Effect.succeed({
								pending: true,
								error: "Old project failure.",
							}),
						);
					return Effect.sync(() => {
						interrupted = true;
					});
				})
			: Effect.succeed({
					pending: false,
				}),
	);
	const { container, renderFn } = mountFn();
	await renderFn("first");
	await vi.waitFor(() => expect(source.readFx).toHaveBeenCalledWith("first"));
	await renderFn("second");
	await vi.waitFor(() => expect(interrupted).toBe(true));
	await act(async () => completeOldFn());
	await vi.waitFor(() => {
		expect(readIndicatorFn(container)?.getAttribute("data-ui-error")).toBe("false");
		expect(readIndicatorFn(container)?.getAttribute("data-ui-pending")).toBe("false");
	});
});
