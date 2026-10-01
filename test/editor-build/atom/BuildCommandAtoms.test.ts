import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { scheduleTask } from "@effect/atom-react";
import { Cause, Deferred, Effect } from "effect";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
	buildProjectFx: vi.fn(),
	saveBuildVersionFx: vi.fn(),
}));

vi.mock("~/application-runtime/service/RendererRuntime", async () => {
	const { Effect, Layer, ManagedRuntime } = await import("effect");
	const { EditorBuildRepository } = await import("~/editor-build/service/EditorBuildRepository");
	const { EditorBuildExport } = await import("~/editor-build/service/EditorBuildExport");
	return {
		RendererRuntime: Object.assign(
			ManagedRuntime.make(
				Layer.mergeAll(
					Layer.succeed(EditorBuildRepository, {
						buildProjectFx: state.buildProjectFx,
						saveBuildVersionFx: state.saveBuildVersionFx,
					}),
					Layer.succeed(EditorBuildExport, {
						saveArtifactFx: () => Effect.die("Unexpected Build export."),
					}),
				),
			),
			{
				runAtomCommandFx: <A, E, R>(effect: import("effect").Effect.Effect<A, E, R>) =>
					effect,
			},
		),
	};
});

import { EditorProjectAtom } from "~/authoring-session/atom/EditorProjectAtom";
import { EditorProjectReplacementEpochAtom } from "~/authoring-session/atom/EditorProjectReplacementEpochAtom";
import {
	editorTestResources,
	editorTestPayload,
} from "~test/project-authoring/support/editorTestPayload";
import { BuildCommandAtoms } from "~/editor-build/atom/BuildCommandAtoms";
import type { EditorProjectBuildSchema } from "~/editor-build/schema/EditorProjectBuildSchema";
import { ProjectRepositoryError } from "~/project-authoring/error/ProjectRepositoryError";

const registries: AtomRegistry.AtomRegistry[] = [];

beforeEach(() => {
	state.buildProjectFx.mockReset();
	state.saveBuildVersionFx
		.mockReset()
		.mockImplementation(({ version }) => Effect.succeed(version));
});

afterEach(() => {
	for (const registry of registries.splice(0)) registry.dispose();
});

describe("BuildCommandAtoms", () => {
	it("pins in-flight Build to the starting replacement and retains that generation across unmount", async () => {
		const completion = Effect.runSync(Deferred.make<EditorProjectBuildSchema.Type>());
		state.buildProjectFx.mockReturnValue(Deferred.await(completion));
		const registry = AtomRegistry.make({
			defaultIdleTTL: 10,
			scheduleTask,
		});
		registries.push(registry);
		const projectAtom = EditorProjectAtom("editor-test");
		const epochAtom = EditorProjectReplacementEpochAtom("editor-test");
		const unmountProject = registry.mount(projectAtom);
		const unmountEpoch = registry.mount(epochAtom);
		registry.set(projectAtom, {
			project: {
				projectId: "editor-test",
				title: "Editor test",
				revision: 3,
				version: {
					major: 1,
					minor: 0,
				},
				createdAtMs: 1,
				updatedAtMs: 1,
				config: prepareGameConfigFn(editorTestPayload.config),
				resources: editorTestResources,
			},
		});
		const buildAtom = BuildCommandAtoms.build("editor-test");
		const unmountBuild = registry.mount(buildAtom);
		registry.set(buildAtom, {
			version: {
				major: 1,
				minor: 0,
			},
		});
		await vi.waitFor(() => expect(state.buildProjectFx).toHaveBeenCalledOnce());
		registry.set(epochAtom, 1);
		await Effect.runPromise(
			Deferred.succeed(completion, {
				projectId: "editor-test",
				version: "1.0",
				revision: 3,
				contentHash: "a".repeat(64),
				size: 1,
				diagnostics: [],
			}),
		);
		await vi.waitFor(() => expect(AsyncResult.isSuccess(registry.get(buildAtom))).toBe(true));
		const result = registry.get(buildAtom);
		if (!AsyncResult.isSuccess(result)) throw new Error("Expected settled Build.");
		expect(result.value).toMatchObject({
			mountedRevision: 3,
			mountedReplacementEpoch: 0,
		});
		unmountBuild();
		unmountEpoch();
		unmountProject();
		await new Promise((resolve) => setTimeout(resolve, 20));
		expect(registry.get(epochAtom)).toBe(1);
		expect(registry.get(buildAtom)).toEqual(result);
	});
	it("remembers output version without an authoring revision even when Build fails across route remount", async () => {
		const failure = new ProjectRepositoryError({
			operation: "build-project",
			message: "Editor project validation failed.",
			diagnostics: [
				{
					code: "resource:unused",
					severity: "warning",
					message: "The asset is not referenced by the project.",
					path: [
						"resources",
						"unused-asset",
					],
					resourceUid: "unused-asset",
				},
			],
		});
		state.buildProjectFx.mockReturnValue(Effect.fail(failure));
		const registry = AtomRegistry.make({
			defaultIdleTTL: 10,
			scheduleTask,
		});
		registries.push(registry);
		const projectAtom = EditorProjectAtom("editor-test");
		const unmountProject = registry.mount(projectAtom);
		registry.set(projectAtom, {
			project: {
				projectId: "editor-test",
				title: "Editor test",
				revision: 3,
				version: {
					major: 1,
					minor: 0,
				},
				createdAtMs: 1,
				updatedAtMs: 1,
				config: prepareGameConfigFn(editorTestPayload.config),
				resources: editorTestResources,
			},
		});
		const buildAtom = BuildCommandAtoms.build("editor-test");
		const unmount = registry.mount(buildAtom);

		registry.set(buildAtom, {
			version: {
				major: 2,
				minor: 1,
				suffix: "demo",
			},
		});
		await vi.waitFor(() => expect(AsyncResult.isFailure(registry.get(buildAtom))).toBe(true));
		unmount();
		await new Promise((resolve) => setTimeout(resolve, 20));

		const remount = registry.mount(buildAtom);
		const result = registry.get(buildAtom);
		expect(AsyncResult.isFailure(result)).toBe(true);
		if (AsyncResult.isFailure(result)) expect(Cause.squash(result.cause)).toBe(failure);
		expect(state.buildProjectFx).toHaveBeenCalledTimes(1);
		expect(registry.get(projectAtom)).toMatchObject({
			revision: 3,
			version: {
				major: 2,
				minor: 1,
				suffix: "demo",
			},
		});
		expect(state.saveBuildVersionFx).toHaveBeenCalledWith({
			projectId: "editor-test",
			version: {
				major: 2,
				minor: 1,
				suffix: "demo",
			},
		});
		expect(state.buildProjectFx).toHaveBeenCalledWith({
			projectId: "editor-test",
		});
		remount();
		unmountProject();
	});
});
