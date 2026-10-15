import type { ProjectPayloadSchema } from "~/project-authoring/schema/ProjectPayloadSchema";
import { serializeProjectFn } from "~/project-authoring/fn/serializeProjectFn";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
// @vitest-environment jsdom

import { Effect } from "effect";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { TestRendererLayer } from "~test/support/layer/TestRendererLayer";

beforeAll(() => {
	Effect.runSync(RendererRuntime.installFx(TestRendererLayer));
	RendererRuntime.runSync(Effect.void);
});
afterAll(() => RendererRuntime.dispose());

import { RegistryContext, scheduleTask } from "@effect/atom-react";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { EditorProjectAtom } from "~/authoring-session/atom/EditorProjectAtom";
import { readEditorProjectSourceFx } from "~/authoring-session/fx/readEditorProjectSourceFx";
import { RendererAtomRegistry } from "~/application-runtime/atom/RendererAtomRegistry";
import { EditorProjectProvider, useEditorProject } from "~/authoring-session/ui/useEditorProject";
import {
	editorTestResources,
	editorTestPayload,
} from "~test/project-authoring/support/editorTestPayload";

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);

const roots: Array<ReturnType<typeof createRoot>> = [];
const registries: AtomRegistry.AtomRegistry[] = [];
const setProjectContext = vi.fn(() => Promise.resolve());
const clearProjectContext = vi.fn(() => Promise.resolve());
const readProject = vi.fn();
let projectChangedListener: ((projectId: string) => void) | undefined;

beforeEach(() => {
	setProjectContext.mockClear();
	clearProjectContext.mockClear();
	readProject.mockReset();
	projectChangedListener = undefined;
	Object.defineProperty(window, "serakki", {
		configurable: true,
		value: {
			editor: {
				onProjectChangedFn: (listener: (projectId: string) => void) => {
					projectChangedListener = listener;
					return () => {
						projectChangedListener = undefined;
					};
				},
				readProjectFn: readProject,
			},
			editorMcp: {
				setProjectContextFn: setProjectContext,
				clearProjectContextFn: clearProjectContext,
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
	Reflect.deleteProperty(window, "serakki");
});

const createProject = (revision: number, projectId = "project"): ProjectPayloadSchema.Type => ({
	projectId,
	title: `Project ${revision}`,
	version: {
		major: 1,
		minor: 0,
	},
	createdAtMs: 1,
	updatedAtMs: 1,
	revision,
	config: prepareGameConfigFn(editorTestPayload.config),
	resources: editorTestResources,
});

describe("EditorProjectProvider", () => {
	it("owns the MCP context only while its project workspace is mounted", async () => {
		const registry = AtomRegistry.make({
			scheduleTask,
		});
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
					createElement(EditorProjectProvider, {
						loaded: createProject(1),
						children: null,
					}),
				),
			);
		});

		expect(setProjectContext).toHaveBeenCalledExactlyOnceWith("project");
		expect(clearProjectContext).not.toHaveBeenCalled();

		await act(async () => root.unmount());
		roots.splice(roots.indexOf(root), 1);
		expect(clearProjectContext).toHaveBeenCalledExactlyOnceWith("project");
	});

	it("replaces a retained project snapshot with the fresh remount loader result", async () => {
		const revisionA = 1;
		const revisionB = 2;
		const registry = AtomRegistry.make({
			scheduleTask,
		});
		registries.push(registry);
		registry.set(EditorProjectAtom("project"), {
			project: createProject(revisionA),
		});
		readProject.mockResolvedValue({
			type: "success",
			value: {
				...serializeProjectFn(createProject(revisionB)),
				title: editorTestPayload.config.meta.title,
			},
		});
		const loaded = await RendererRuntime.runPromise(
			readEditorProjectSourceFx("project").pipe(
				Effect.provideService(AtomRegistry.AtomRegistry, registry),
			),
		);
		const Probe = () => createElement("output", null, useEditorProject().revision);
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
						EditorProjectProvider,
						{
							loaded,
						},
						createElement(Probe),
					),
				),
			);
		});

		expect(container.textContent).toBe(String(revisionB));
		expect(registry.get(EditorProjectAtom("project"))?.revision).toBe(revisionB);
	});

	it("keeps the newest canonical project when MCP reloads finish out of order", async () => {
		const projectId = "mcp-refresh-project";
		const pendingReads: Array<(result: unknown) => void> = [];
		readProject.mockImplementation(
			() =>
				new Promise((resolve) => {
					pendingReads.push(resolve);
				}),
		);
		const Probe = () => createElement("output", null, useEditorProject().revision);
		const container = document.createElement("div");
		document.body.append(container);
		const root = createRoot(container);
		roots.push(root);

		await act(async () => {
			root.render(
				createElement(
					RegistryContext.Provider,
					{
						value: RendererAtomRegistry,
					},
					createElement(
						EditorProjectProvider,
						{
							loaded: createProject(1, projectId),
						},
						createElement(Probe),
					),
				),
			);
		});
		await act(async () => {
			projectChangedListener?.("another-project");
			projectChangedListener?.(projectId);
			projectChangedListener?.(projectId);
			await vi.waitFor(() => expect(pendingReads).toHaveLength(2));
		});
		await act(async () => {
			pendingReads[1]?.({
				type: "success",
				value: {
					...serializeProjectFn(createProject(3, projectId)),
					title: editorTestPayload.config.meta.title,
				},
			});
			await vi.waitFor(() => expect(container.textContent).toBe("3"));
		});
		await act(async () => {
			pendingReads[0]?.({
				type: "success",
				value: {
					...serializeProjectFn(createProject(2, projectId)),
					title: editorTestPayload.config.meta.title,
				},
			});
			await vi.waitFor(() => expect(pendingReads).toHaveLength(3));
			pendingReads[2]?.({
				type: "success",
				value: {
					...serializeProjectFn(createProject(3, projectId)),
					title: editorTestPayload.config.meta.title,
				},
			});
		});

		expect(readProject).toHaveBeenCalledTimes(3);
		expect(container.textContent).toBe("3");
	});

	it("rejects a loader result when a newer project was published after loading began", async () => {
		const revisionB = 2;
		const revisionC = 3;
		const registry = AtomRegistry.make({
			scheduleTask,
		});
		registries.push(registry);
		registry.set(EditorProjectAtom("project"), {
			project: createProject(revisionB),
		});
		registry.set(EditorProjectAtom("project"), {
			project: createProject(revisionC),
		});
		const Probe = () => createElement("output", null, useEditorProject().revision);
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
						EditorProjectProvider,
						{
							loaded: createProject(revisionB),
						},
						createElement(Probe),
					),
				),
			);
		});

		expect(container.textContent).toBe(String(revisionC));
		expect(registry.get(EditorProjectAtom("project"))?.revision).toBe(revisionC);
	});
});
