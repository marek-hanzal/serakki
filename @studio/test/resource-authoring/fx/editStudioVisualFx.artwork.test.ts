import { StudioTestUids } from "~test/project-authoring/support/studioTestPayload";
import type { ProjectPayloadSchema } from "~studio/project-authoring/schema/ProjectPayloadSchema";
import { readTestRendererApiFn } from "~test/support/readTestRendererApiFn";
import { ProjectResourceUrls } from "~studio/project-resource/service/ProjectResourceUrls";
import { createHttpProjectResourceUrlsFx } from "~studio/project-resource/fx/createHttpProjectResourceUrlsFx";
import { ApplicationDiagnostics } from "~/application-diagnostics/service/ApplicationDiagnostics";
import { RendererLifecycle } from "~/application-runtime/service/RendererLifecycle";
import { IdleRendererLifecycle } from "~test/support/IdleRendererLifecycle";
import { createTestApplicationDiagnosticsFx } from "~test/support/fx/createTestApplicationDiagnosticsFx";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { createProjectWriteAdmissionFx } from "~studio/project-authoring/fx/createProjectWriteAdmissionFx";
import { ProjectWriteAdmission } from "~studio/project-authoring/service/ProjectWriteAdmission";

import { scheduleTask } from "@effect/atom-react";
import { Effect } from "effect";
import { StudioBoardGameResource } from "~studio/studio-board/service/StudioBoardGameResource";
import { createStudioBoardGameResourceFx } from "~studio/studio-board/fx/createStudioBoardGameResourceFx";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";
import { afterEach, describe, expect, it, vi } from "vitest";

import { StudioProjectAtom } from "~studio/authoring-session/atom/StudioProjectAtom";
import { ProjectRepository } from "~studio/project-authoring/service/ProjectRepository";
import { ProjectRepositoryError } from "~studio/project-authoring/error/ProjectRepositoryError";
import { StudioResourceFiles } from "~studio/resource-authoring/service/StudioResourceFiles";
import { createTestStudioResourceReplacementFx } from "~test/support/fx/createTestStudioResourceReplacementFx";
import { editStudioVisualFx } from "~studio/resource-authoring/fx/editStudioVisualFx";
import {
	studioTestResources,
	studioTestPayload,
} from "~test/project-authoring/support/studioTestPayload";
import { UnusedStudioProjectRepository } from "~test/support/UnusedStudioProjectRepository";

const registries: AtomRegistry.AtomRegistry[] = [];

const createProject = (revision = 3): ProjectPayloadSchema.Type => ({
	projectId: "project",
	title: studioTestPayload.config.meta.title,
	version: {
		major: 1,
		minor: 0,
	},
	createdAtMs: 1,
	updatedAtMs: revision + 1,
	revision,
	config: prepareGameConfigFn(studioTestPayload.config),
	resources: studioTestResources,
});

const createRepository = (
	replaceResourceFx: ProjectRepository.Service["replaceResourceFx"],
	project = createProject(),
): ProjectRepository.Service => ({
	...UnusedStudioProjectRepository,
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

describe("Resource Authoring editStudioVisualFx: artwork", () => {
	it("plans a title-only replacement from the canonical snapshot without native file access", async () => {
		const registry = AtomRegistry.make({
			scheduleTask,
		});
		registries.push(registry);
		const project = createProject();
		const projectAtom = StudioProjectAtom(project.projectId);
		registry.mount(projectAtom);
		registry.set(projectAtom, {
			project: {
				...project,
				revision: project.revision - 1,
			},
		});
		const replaceResourceFx = vi.fn<ProjectRepository.Service["replaceResourceFx"]>(
			({ resource }) =>
				Effect.succeed({
					...project,
					title: project.config.meta.title,
					revision: project.revision + 1,
					updatedAtMs: project.updatedAtMs + 1,
					resources: project.resources.map((existing) =>
						existing.uid === StudioTestUids.waterArtwork
							? {
									...existing,
									title: resource.title,
								}
							: existing,
					),
				}),
		);

		await Effect.runPromise(
			editStudioVisualFx({
				expectedRevision: project.revision,
				type: "artwork",
				title: "New water",
				projectId: project.projectId,
				resourceUid: StudioTestUids.waterArtwork,
			}).pipe(
				Effect.provideService(ProjectRepository, createRepository(replaceResourceFx)),
				Effect.provideService(
					StudioBoardGameResource,
					Effect.runSync(
						createStudioBoardGameResourceFx().pipe(
							Effect.provideService(RendererLifecycle, IdleRendererLifecycle),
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
				resourceUid: StudioTestUids.waterArtwork,
				expectedRevision: project.revision,
				projectId: project.projectId,
				resource: {
					uid: StudioTestUids.waterArtwork,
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
		const projectAtom = StudioProjectAtom(project.projectId);
		registry.mount(projectAtom);
		registry.set(projectAtom, {
			project,
		});
		const replaceResourceFx = vi.fn<ProjectRepository.Service["replaceResourceFx"]>(() =>
			Effect.fail(
				new ProjectRepositoryError({
					operation: "replace-resource",
					message: "stale revision",
				}),
			),
		);

		await expect(
			Effect.runPromise(
				editStudioVisualFx({
					expectedRevision: project.revision - 1,
					type: "artwork",
					title: "New water",
					projectId: project.projectId,
					resourceUid: StudioTestUids.waterArtwork,
				}).pipe(
					Effect.provideService(ProjectRepository, createRepository(replaceResourceFx)),
					Effect.provideService(
						StudioBoardGameResource,
						Effect.runSync(
							createStudioBoardGameResourceFx().pipe(
								Effect.provideService(RendererLifecycle, IdleRendererLifecycle),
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
						StudioResourceFiles,
						Effect.runSync(
							createTestStudioResourceReplacementFx(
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
		expect(
			registry.get(projectAtom)?.config.itemById.get(StudioTestUids.water)?.artwork
				.materialUid,
		).toBe(StudioTestUids.waterMaterial);
	});
});
