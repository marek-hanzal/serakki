import { StudioTestUids } from "~test/project-authoring/support/studioTestPayload";
// @vitest-environment jsdom

import { Effect, Fiber } from "effect";
import { afterEach, describe, expect, it, vi } from "vitest";
import { StudioProjectAtom } from "~studio/authoring-session/atom/StudioProjectAtom";
import { ProjectWriteAdmission } from "~studio/project-authoring/service/ProjectWriteAdmission";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { importStudioResourcesFx } from "~studio/resource-authoring/fx/importStudioResourcesFx";
import { createTestRendererRuntime } from "~test/support/createTestRendererRuntime";
import {
	studioTestPayload,
	studioTestResources,
} from "~test/project-authoring/support/studioTestPayload";

const project = {
	projectId: "project",
	title: "Studio test",
	version: {
		major: 1,
		minor: 0,
	},
	createdAtMs: 1,
	updatedAtMs: 2,
	revision: 2,
	config: studioTestPayload.config,
	resources: studioTestResources,
};
const response = {
	type: "success",
	value: {
		project,
		resourceUids: [
			StudioTestUids.waterArtwork,
		],
	},
} as const;
const props = {
	projectId: "project",
	type: "artwork",
	files: [],
} as const;

afterEach(() => vi.unstubAllGlobals());

describe("resource import settlement", () => {
	it("rejects import before native dispatch during project replacement", async () => {
		const { rendererRuntime, atomRegistry } = createTestRendererRuntime({
			createResourceFx: () => Effect.die("Unused Game resource."),
		});
		const admission = await rendererRuntime.runPromise(ProjectWriteAdmission);
		const release = Effect.runSync(
			admission.acquireReplacementFx("refresh-project", () => false),
		);
		const importResourcesFn = vi.fn(async () => response);
		vi.stubGlobal("serakkiStudio", {
			studio: {
				importResourcesFn,
			},
		});
		try {
			await expect(
				rendererRuntime.runPromise(importStudioResourcesFx(props)),
			).rejects.toMatchObject({
				operation: "upsert-resource",
			});
			expect(importResourcesFn).not.toHaveBeenCalled();
			expect(atomRegistry.get(StudioProjectAtom("project"))).toBeUndefined();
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
		vi.stubGlobal("serakkiStudio", {
			studio: {
				importResourcesFn: () => {
					markStarted();
					return native;
				},
			},
		});
		const { rendererRuntime, atomRegistry } = createTestRendererRuntime({
			createResourceFx: () => Effect.die("Unused Game resource."),
		});
		const fiber = rendererRuntime.runFork(importStudioResourcesFx(props));
		try {
			await started;
			const interruption = Effect.runPromise(Fiber.interrupt(fiber));
			finishNative(response);
			await interruption;
			expect(atomRegistry.get(StudioProjectAtom("project"))).toEqual({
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
