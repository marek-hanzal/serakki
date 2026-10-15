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
import { ProjectRepositoryError } from "~/project-authoring/error/ProjectRepositoryError";
import { EditorResourceFiles } from "~/resource-authoring/service/EditorResourceFiles";
import { createTestEditorResourceReplacementFx } from "~test/support/fx/createTestEditorResourceReplacementFx";
import { editEditorVisualFx } from "~/resource-authoring/fx/editEditorVisualFx";
import {
	editorTestResources,
	editorTestPayload,
} from "~test/project-authoring/support/editorTestPayload";
import { UnusedEditorProjectRepository } from "~test/support/UnusedEditorProjectRepository";

const registries: AtomRegistry.AtomRegistry[] = [];

const createProject = (revision = 3): ProjectPayloadSchema.Type => ({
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

const createRepository = (
	replaceResourceFx: ProjectRepositoryService["replaceResourceFx"],
	project = createProject(),
): ProjectRepositoryService => ({
	...UnusedEditorProjectRepository,
	awaitIdleFx: Effect.void,
	createProjectFx: () => Effect.die("Unexpected create."),
	listProjectsFx: Effect.die("Unexpected list."),
	readProjectFx: () => Effect.succeed(project),
	replaceConfigFx: () => Effect.die("Unexpected config save."),
	replaceResourceFx,
	deleteItemFx: () => Effect.die("Unexpected item delete."),
	upsertItemFx: () => Effect.die("Unexpected item save."),
});

afterEach(() => {
	for (const registry of registries.splice(0)) registry.dispose();
});

describe("Resource Authoring editEditorVisualFx: artwork", () => {
	it("plans a title-only replacement from the canonical snapshot without native file access", async () => {
		const registry = AtomRegistry.make({
			scheduleTask,
		});
		registries.push(registry);
		const project = createProject();
		const projectAtom = EditorProjectAtom(project.projectId);
		registry.mount(projectAtom);
		registry.set(projectAtom, {
			project: {
				...project,
				revision: project.revision - 1,
			},
		});
		const replaceResourceFx = vi.fn<ProjectRepositoryService["replaceResourceFx"]>(
			({ resource }) =>
				Effect.succeed({
					...project,
					title: project.config.meta.title,
					revision: project.revision + 1,
					updatedAtMs: project.updatedAtMs + 1,
					resources: project.resources.map((existing) =>
						existing.uid === "item-water"
							? {
									...existing,
									title: resource.title,
								}
							: existing,
					),
				}),
		);

		await Effect.runPromise(
			editEditorVisualFx({
				expectedRevision: project.revision,
				type: "artwork",
				title: "New water",
				projectId: project.projectId,
				resourceUid: "item-water",
			}).pipe(
				Effect.provideService(ProjectRepository, createRepository(replaceResourceFx)),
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
		);

		expect(replaceResourceFx).toHaveBeenCalledWith(
			expect.objectContaining({
				resourceUid: "item-water",
				expectedRevision: project.revision,
				projectId: project.projectId,
				resource: {
					uid: "item-water",
					title: "New water",
					type: "artwork",
				},
			}),
		);
		expect(registry.get(projectAtom)?.config).toBe(project.config);
		expect(registry.get(projectAtom)?.revision).toBe(project.revision + 1);
	});

	it("does not publish replacement state after a stale revision rejection", async () => {
		const registry = AtomRegistry.make({
			scheduleTask,
		});
		registries.push(registry);
		const project = createProject();
		const projectAtom = EditorProjectAtom(project.projectId);
		registry.mount(projectAtom);
		registry.set(projectAtom, {
			project,
		});
		const replaceResourceFx = vi.fn<ProjectRepositoryService["replaceResourceFx"]>(() =>
			Effect.fail(
				new ProjectRepositoryError({
					operation: "replace-resource",
					message: "stale revision",
				}),
			),
		);

		await expect(
			Effect.runPromise(
				editEditorVisualFx({
					expectedRevision: project.revision - 1,
					type: "artwork",
					title: "New water",
					projectId: project.projectId,
					resourceUid: "item-water",
				}).pipe(
					Effect.provideService(ProjectRepository, createRepository(replaceResourceFx)),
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
						EditorResourceFiles,
						Effect.runSync(
							createTestEditorResourceReplacementFx(
								(file) => readTestRendererApiFn().file.readPathFn(file),
								replaceResourceFx,
							),
						),
					),
					Effect.provideService(
						ProjectWriteAdmission,
						Effect.runSync(createProjectWriteAdmissionFx),
					),
				),
			),
		).rejects.toThrow("changed from revision 2 to 3");
		expect(replaceResourceFx).not.toHaveBeenCalled();
		expect(registry.get(projectAtom)?.revision).toBe(project.revision);
		expect(registry.get(projectAtom)?.config.itemById.get("water")?.artwork.default[0]).toBe(
			"item-water",
		);
	});
});
