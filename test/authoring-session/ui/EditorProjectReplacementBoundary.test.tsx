import type { ProjectPayloadSchema } from "~/project-authoring/schema/ProjectPayloadSchema";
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
import { act, createElement, useState } from "react";
import { createRoot } from "react-dom/client";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { EditorProjectAtom } from "~/authoring-session/atom/EditorProjectAtom";
import { EditorProjectReplacementEpochAtom } from "~/authoring-session/atom/EditorProjectReplacementEpochAtom";
import { EditorProjectProvider } from "~/authoring-session/ui/EditorProjectProvider";
import { useEditorProject } from "~/authoring-session/ui/useEditorProject";
import { EditorProjectReplacementBoundary } from "~/authoring-session/ui/EditorProjectReplacementBoundary";
import {
	editorTestResources,
	editorTestPayload,
} from "~test/project-authoring/support/editorTestPayload";

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);

const roots: Array<ReturnType<typeof createRoot>> = [];
const registries: AtomRegistry.AtomRegistry[] = [];
const projectAtom = EditorProjectAtom("project");

beforeEach(() => {
	Object.defineProperty(window, "serakki", {
		configurable: true,
		value: {
			editor: {
				onProjectChangedFn: () => () => undefined,
			},
			editorMcp: {
				clearProjectContextFn: () => Promise.resolve(),
				setProjectContextFn: () => Promise.resolve(),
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

const createProject = (revision: number): ProjectPayloadSchema.Type => ({
	projectId: "project",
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

describe("EditorProjectReplacementBoundary", () => {
	it("remounts only after an explicit whole-project replacement", async () => {
		const registry = AtomRegistry.make({
			scheduleTask,
		});
		registries.push(registry);
		registry.set(projectAtom, {
			project: createProject(1),
		});
		let mount = 0;
		const Probe = () => {
			const [mountedAs] = useState(() => ++mount);
			const project = useEditorProject();
			return createElement("output", null, `${project.revision}:${mountedAs}`);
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
					createElement(
						EditorProjectProvider,
						{
							loaded: createProject(1),
						},
						createElement(EditorProjectReplacementBoundary, null, createElement(Probe)),
					),
				),
			);
		});
		expect(container.textContent).toBe("1:1");

		await act(async () => {
			registry.set(projectAtom, {
				project: createProject(2),
			});
		});
		expect(container.textContent).toBe("2:1");

		await act(async () => {
			registry.set(EditorProjectReplacementEpochAtom("project"), 1);
		});
		expect(container.textContent).toBe("2:2");
	});
});
