// @vitest-environment jsdom

import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { Effect, Fiber } from "effect";
import { afterEach, describe, expect, it, vi } from "vitest";
import { EditorProjectAtom } from "~/authoring-session/atom/EditorProjectAtom";
import { ProjectWriteAdmission } from "~/project-authoring/service/ProjectWriteAdmission";
import { importEditorResourcesFx } from "~/resource-authoring/fx/importEditorResourcesFx";
import { createTestRendererRuntime } from "~test/support/createTestRendererRuntime";
import {
	editorTestPayload,
	editorTestResources,
} from "~test/project-authoring/support/editorTestPayload";

const project = {
	projectId: "project",
	title: "Editor test",
	version: {
		major: 1,
		minor: 0,
	},
	createdAtMs: 1,
	updatedAtMs: 2,
	revision: 2,
	config: editorTestPayload.config,
	resources: editorTestResources,
};
const response = {
	type: "success",
	value: {
		project,
		resourceUids: [
			"item-water",
		],
	},
} as const;
const props = {
	projectId: "project",
	type: "artwork",
	files: [],
} as const;

afterEach(() => vi.unstubAllGlobals());

describe("native resource import settlement", () => {
	it("rejects import before native dispatch during project replacement", async () => {
		const { rendererRuntime, atomRegistry } = createTestRendererRuntime({
			createResourceFx: () => Effect.die("Unused Game resource."),
		});
		const admission = await rendererRuntime.runPromise(ProjectWriteAdmission);
		const release = Effect.runSync(
			admission.acquireReplacementFx("refresh-project", () => false),
		);
		const importResourcesFn = vi.fn(async () => response);
		vi.stubGlobal("serakki", {
			editor: {
				importResourcesFn,
			},
		});
		try {
			await expect(
				rendererRuntime.runPromise(importEditorResourcesFx(props)),
			).rejects.toMatchObject({
				operation: "upsert-resource",
			});
			expect(importResourcesFn).not.toHaveBeenCalled();
			expect(atomRegistry.get(EditorProjectAtom("project"))).toBeUndefined();
		} finally {
			Effect.runSync(release);
			await rendererRuntime.dispose();
			atomRegistry.dispose();
		}
	});

	it("publishes a dispatched native commit even when its caller is interrupted", async () => {
		let finishNative!: (value: typeof response) => void;
		const native = new Promise<typeof response>((resolve) => {
			finishNative = resolve;
		});
		let markStarted!: () => void;
		const started = new Promise<void>((resolve) => {
			markStarted = resolve;
		});
		vi.stubGlobal("serakki", {
			editor: {
				importResourcesFn: () => {
					markStarted();
					return native;
				},
			},
		});
		const { rendererRuntime, atomRegistry } = createTestRendererRuntime({
			createResourceFx: () => Effect.die("Unused Game resource."),
		});
		const fiber = rendererRuntime.runFork(importEditorResourcesFx(props));
		try {
			await started;
			const interruption = Effect.runPromise(Fiber.interrupt(fiber));
			finishNative(response);
			await interruption;
			expect(atomRegistry.get(EditorProjectAtom("project"))).toEqual({
				...project,
				config: prepareGameConfigFn(project.config),
			});
		} finally {
			finishNative(response);
			await Effect.runPromise(Fiber.interrupt(fiber));
			await rendererRuntime.dispose();
			atomRegistry.dispose();
		}
	});
});
