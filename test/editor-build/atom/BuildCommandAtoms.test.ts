import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import type { ProjectPayloadSchema } from "~/project-authoring/schema/ProjectPayloadSchema";
import type { EditorBoardGameResource as Board } from "~/editor-board/service/EditorBoardGameResource";
import { scheduleTask } from "@effect/atom-react";
import { Cause, Deferred, Effect } from "effect";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => {
	return {
		buildProjectFx: vi.fn(),
		saveBuildVersionFx: vi.fn(),
		projects: new Map<string, ProjectPayloadSchema.Type>(),
	};
});

vi.mock("~/application-runtime/service/RendererRuntime", async () => {
	const { Effect, Layer, ManagedRuntime, SubscriptionRef } = await import("effect");
	const { EditorBuildRepository } = await import("~/editor-build/service/EditorBuildRepository");
	const { EditorBuildExport } = await import("~/editor-build/service/EditorBuildExport");
	const { ProjectRepository } = await import("~/project-authoring/service/ProjectRepository");
	const { UnusedEditorProjectRepository } = await import(
		"~test/support/UnusedEditorProjectRepository"
	);
	const { ProjectWriteAdmission } = await import(
		"~/project-authoring/service/ProjectWriteAdmission"
	);
	const { createProjectWriteAdmissionFx } = await import(
		"~/project-authoring/fx/createProjectWriteAdmissionFx"
	);
	const { EditorBoardGameResource } = await import(
		"~/editor-board/service/EditorBoardGameResource"
	);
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
					Layer.effect(ProjectWriteAdmission, createProjectWriteAdmissionFx),
					Layer.succeed(ProjectRepository, {
						...UnusedEditorProjectRepository,
						readProjectFx: (projectId) =>
							Effect.sync(() => state.projects.get(projectId) ?? null),
						awaitIdleFx: Effect.die("Unexpected idle join"),
						createProjectFx: () => Effect.die("Unexpected project creation"),
						deleteItemFx: () => Effect.die("Unexpected item deletion"),
						listProjectsFx: Effect.die("Unexpected project list"),
						replaceConfigFx: () => Effect.die("Unexpected config replacement"),
						replaceResourceFx: () => Effect.die("Unexpected resource replacement"),
						upsertItemFx: () => Effect.die("Unexpected item write"),
					}),
					Layer.effect(
						EditorBoardGameResource,
						Effect.gen(function* () {
							return {
								state: yield* SubscriptionRef.make<Board.State>({
									type: "idle",
								}),
								manualMode: yield* SubscriptionRef.make(false),
								setModeFx: () => Effect.die("Unexpected Board mode"),
								runCommandsFx: () => Effect.die("Unexpected Board commands"),
								registerSceneCaptureFn: () => () => undefined,
								resetFx: () => Effect.die("Unexpected Board reset"),
								syncFx: () => Effect.die("Unexpected Board route acquisition"),
								publishFx: () => Effect.void,
								advanceNoopFx: () => Effect.die("Unexpected Board commit"),
								releaseCurrentFx: Effect.void,
								shutdownFx: Effect.void,
							};
						}),
					),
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

const createProjectFn = (): ProjectPayloadSchema.Type => ({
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
});

const registries: AtomRegistry.AtomRegistry[] = [];

beforeEach(() => {
	state.projects.set("editor-test", createProjectFn());
	state.buildProjectFx.mockReset();
	state.saveBuildVersionFx.mockReset().mockImplementation(({ version }) =>
		Effect.sync(() => {
			const project = state.projects.get("editor-test");
			if (project === undefined) throw new Error("Missing canonical project");
			state.projects.set(project.projectId, {
				...project,
				version,
			});
			return version;
		}),
	);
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
			project: createProjectFn(),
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
			project: createProjectFn(),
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
