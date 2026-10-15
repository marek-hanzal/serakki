import type { ProjectPayloadSchema } from "~/project-authoring/schema/ProjectPayloadSchema";
import { readTestRendererApiFn } from "~test/support/readTestRendererApiFn";
import { ProjectResourceUrls } from "~/project-resource/service/ProjectResourceUrls";
import { createHttpProjectResourceUrlsFx } from "~/project-resource/fx/createHttpProjectResourceUrlsFx";
import { ApplicationDiagnostics } from "~/application-diagnostics/service/ApplicationDiagnostics";
import { createTestApplicationDiagnosticsFx } from "~test/support/fx/createTestApplicationDiagnosticsFx";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { createProjectWriteAdmissionFx } from "~/project-authoring/fx/createProjectWriteAdmissionFx";
import { ProjectWriteAdmission } from "~/project-authoring/service/ProjectWriteAdmission";
import { scheduleTask } from "@effect/atom-react";
import { Effect } from "effect";
import { EditorBoardGameResource } from "~/editor-board/service/EditorBoardGameResource";
import { createEditorBoardGameResourceFx } from "~/editor-board/fx/createEditorBoardGameResourceFx";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";
import { afterEach, describe, expect, it, vi } from "vitest";

import { EditorProjectAtom } from "~/authoring-session/atom/EditorProjectAtom";
import {
	ProjectRepository,
	type ProjectRepositoryService,
} from "~/project-authoring/service/ProjectRepository";
import { UnavailableEditorProjectRepository } from "~test/support/createTestRendererRuntime";
import { saveProjectConfigFx } from "~/project-authoring/fx/saveProjectConfigFx";
import {
	editorTestResources,
	editorTestPayload,
} from "~test/project-authoring/support/editorTestPayload";
import { UnusedEditorProjectRepository } from "~test/support/UnusedEditorProjectRepository";

const registries: AtomRegistry.AtomRegistry[] = [];

const createProject = (revision = 0): ProjectPayloadSchema.Type => ({
	projectId: "project",
	title: editorTestPayload.config.meta.title,
	version: {
		major: 1,
		minor: 0,
	},
	createdAtMs: 1,
	updatedAtMs: revision + 1,
	revision,
	config: prepareGameConfigFn(editorTestPayload.config),
	resources: editorTestResources,
});

afterEach(() => {
	for (const registry of registries.splice(0)) registry.dispose();
});

describe("saveProjectConfigFx", () => {
	it("atomically commits and publishes one complete config", async () => {
		const registry = AtomRegistry.make({
			scheduleTask,
		});
		registries.push(registry);
		const projectAtom = EditorProjectAtom("project");
		registry.mount(projectAtom);
		registry.set(projectAtom, {
			project: createProject(),
		});
		const config = {
			...editorTestPayload.config,
			meta: {
				...editorTestPayload.config.meta,
				title: "Edited project",
			},
		};
		const replaceConfigFx = vi.fn<ProjectRepositoryService["replaceConfigFx"]>(
			({ config: committed }) => {
				const { resources: _resources, ...commit } = createProject(1);
				return Effect.succeed({
					...commit,
					previousRevision: 0,
					title: committed.meta.title,
					config: prepareGameConfigFn(committed),
				});
			},
		);
		const repository: ProjectRepositoryService = {
			...UnusedEditorProjectRepository,
			awaitIdleFx: Effect.void,
			createProjectFx: () => Effect.die("Unexpected create."),
			listProjectsFx: Effect.die("Unexpected list."),
			readProjectFx: () => Effect.succeed(createProject()),
			replaceConfigFx,
			replaceResourceFx: () => Effect.die("Unexpected resource replacement."),
			deleteItemFx: () => Effect.die("Unexpected item delete."),
			upsertItemFx: () => Effect.die("Unexpected item save."),
		};

		await expect(
			Effect.runPromise(
				saveProjectConfigFx({
					config,
					expectedRevision: 0,
					projectId: "project",
				}).pipe(
					Effect.provideService(ProjectRepository, repository),
					Effect.provideService(
						EditorBoardGameResource,
						Effect.runSync(
							createEditorBoardGameResourceFx().pipe(
								Effect.provideService(
									ProjectResourceUrls,
									Effect.runSync(
										createHttpProjectResourceUrlsFx({
											baseUrl: "http://localhost/api",
										}),
									),
								),
								Effect.provideService(
									ApplicationDiagnostics,
									Effect.runSync(
										createTestApplicationDiagnosticsFx(() =>
											typeof window === "undefined"
												? undefined
												: readTestRendererApiFn()?.diagnostics,
										),
									),
								),
							),
						),
					),
					Effect.provideService(AtomRegistry.AtomRegistry, registry),
					Effect.provideService(
						ProjectWriteAdmission,
						Effect.runSync(createProjectWriteAdmissionFx),
					),
				),
			),
		).resolves.toEqual(config);
		expect(replaceConfigFx).toHaveBeenCalledWith({
			config,
			expectedRevision: 0,
			projectId: "project",
		});
		expect(registry.get(projectAtom)?.revision).toBe(1);
		expect(registry.get(projectAtom)?.config.meta.title).toBe("Edited project");
		expect(registry.get(projectAtom)?.resources).toBe(editorTestResources);
	});

	it("rejects a stale form before validation or write and does not publish a fake revision", async () => {
		const registry = AtomRegistry.make({
			scheduleTask,
		});
		registries.push(registry);
		const projectAtom = EditorProjectAtom("project");
		registry.mount(projectAtom);
		registry.set(projectAtom, {
			project: createProject(1),
		});
		const replaceConfigFx = vi.fn<ProjectRepositoryService["replaceConfigFx"]>();
		const repository: ProjectRepositoryService = {
			...UnusedEditorProjectRepository,
			awaitIdleFx: Effect.void,
			createProjectFx: () => Effect.die("Unexpected create."),
			listProjectsFx: Effect.die("Unexpected list."),
			readProjectFx: () => Effect.succeed(createProject(1)),
			replaceConfigFx,
			replaceResourceFx: () => Effect.die("Unexpected resource replacement."),
			deleteItemFx: () => Effect.die("Unexpected item delete."),
			upsertItemFx: () => Effect.die("Unexpected item save."),
		};

		await expect(
			Effect.runPromise(
				saveProjectConfigFx({
					config: {
						...editorTestPayload.config,
						meta: {
							...editorTestPayload.config.meta,
							title: "Stale edit",
						},
					},
					expectedRevision: 0,
					projectId: "project",
				}).pipe(
					Effect.provideService(ProjectRepository, repository),
					Effect.provideService(
						EditorBoardGameResource,
						Effect.runSync(
							createEditorBoardGameResourceFx().pipe(
								Effect.provideService(
									ProjectResourceUrls,
									Effect.runSync(
										createHttpProjectResourceUrlsFx({
											baseUrl: "http://localhost/api",
										}),
									),
								),
								Effect.provideService(
									ApplicationDiagnostics,
									Effect.runSync(
										createTestApplicationDiagnosticsFx(() =>
											typeof window === "undefined"
												? undefined
												: readTestRendererApiFn()?.diagnostics,
										),
									),
								),
							),
						),
					),
					Effect.provideService(AtomRegistry.AtomRegistry, registry),
					Effect.provideService(
						ProjectWriteAdmission,
						Effect.runSync(createProjectWriteAdmissionFx),
					),
				),
			),
		).rejects.toMatchObject({
			reason: "revision-conflict",
		});
		expect(replaceConfigFx).not.toHaveBeenCalled();
		expect(registry.get(projectAtom)?.revision).toBe(1);
		expect(registry.get(projectAtom)?.config.meta.title).toBe(
			editorTestPayload.config.meta.title,
		);
	});

	it("rejects invalid config before repository admission", async () => {
		const registry = AtomRegistry.make({
			scheduleTask,
		});
		registries.push(registry);
		const replaceConfigFx = vi.fn<ProjectRepositoryService["replaceConfigFx"]>();
		const repository = {
			...UnavailableEditorProjectRepository,
			replaceConfigFx,
		} satisfies ProjectRepositoryService;
		await expect(
			Effect.runPromise(
				saveProjectConfigFx({
					config: {
						...editorTestPayload.config,
						meta: {
							...editorTestPayload.config.meta,
							title: "",
						},
					},
					expectedRevision: 0,
					projectId: "project",
				}).pipe(
					Effect.provideService(ProjectRepository, repository),
					Effect.provideService(
						EditorBoardGameResource,
						Effect.runSync(
							createEditorBoardGameResourceFx().pipe(
								Effect.provideService(
									ProjectResourceUrls,
									Effect.runSync(
										createHttpProjectResourceUrlsFx({
											baseUrl: "http://localhost/api",
										}),
									),
								),
								Effect.provideService(
									ApplicationDiagnostics,
									Effect.runSync(
										createTestApplicationDiagnosticsFx(() =>
											typeof window === "undefined"
												? undefined
												: readTestRendererApiFn()?.diagnostics,
										),
									),
								),
							),
						),
					),
					Effect.provideService(AtomRegistry.AtomRegistry, registry),
					Effect.provideService(
						ProjectWriteAdmission,
						Effect.runSync(createProjectWriteAdmissionFx),
					),
				),
			),
		).rejects.toThrow("project configuration is invalid");
		expect(replaceConfigFx).not.toHaveBeenCalled();
	});
});
