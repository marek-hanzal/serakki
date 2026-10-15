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
import { saveFx } from "~/item-authoring/fx/saveFx";
import {
	editorTestResources,
	editorTestPayload,
} from "~test/project-authoring/support/editorTestPayload";
import { UnusedEditorProjectRepository } from "~test/support/UnusedEditorProjectRepository";

const diagnostics = vi.hoisted<{
	records: Array<
		import("~/application-diagnostics/schema/DiagnosticRecordSchema").DiagnosticRecordSchema.Type
	>;
}>(() => ({
	records: [],
}));
vi.mock("~/application-diagnostics/fx/writeDiagnosticRecordFx", () => ({
	writeDiagnosticRecordFx: (
		record: import("~/application-diagnostics/schema/DiagnosticRecordSchema").DiagnosticRecordSchema.Type,
	) =>
		Effect.sync(() => {
			diagnostics.records.push(record);
		}),
}));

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

const createFixture = () => {
	const registry = AtomRegistry.make({
		scheduleTask,
	});
	registries.push(registry);
	const upsertItemFx = vi.fn<ProjectRepositoryService["upsertItemFx"]>(({ item }) => {
		const { resources: _resources, ...commit } = createProject(1);
		return Effect.succeed({
			...commit,
			previousRevision: 0,
			config: prepareGameConfigFn({
				...editorTestPayload.config,
				items: {
					...editorTestPayload.config.items,
					[item.uid]: item,
				},
			}),
		});
	});
	const replaceConfigFx = vi.fn<ProjectRepositoryService["replaceConfigFx"]>(({ config }) => {
		const { resources: _resources, ...commit } = createProject(1);
		return Effect.succeed({
			...commit,
			previousRevision: 0,
			config: prepareGameConfigFn(config),
		});
	});
	const repository: ProjectRepositoryService = {
		...UnusedEditorProjectRepository,
		awaitIdleFx: Effect.void,
		createProjectFx: () => Effect.die("Unexpected create."),
		listProjectsFx: Effect.die("Unexpected list."),
		readProjectFx: () => Effect.die("Unexpected read."),
		replaceConfigFx,
		replaceResourceFx: () => Effect.die("Unexpected resource replacement."),
		deleteItemFx: () => Effect.die("Unexpected item delete."),
		upsertItemFx,
	};
	return {
		registry,
		repository,
		replaceConfigFx,
		upsertItemFx,
	};
};

afterEach(() => {
	diagnostics.records.length = 0;
	for (const registry of registries.splice(0)) registry.dispose();
});

describe("saveFx", () => {
	it("reports a committed item missing from the visible revision without changing save settlement", async () => {
		const fixture = createFixture();
		const projectAtom = EditorProjectAtom("project");
		fixture.registry.mount(projectAtom);
		fixture.registry.set(projectAtom, {
			project: createProject(),
		});
		const item = {
			...editorTestPayload.config.items.water,
			uid: "new-item",
		};
		fixture.upsertItemFx.mockImplementationOnce(() => {
			const { resources: _resources, ...commit } = createProject(2);
			return Effect.succeed({
				...commit,
				previousRevision: 1,
				config: prepareGameConfigFn({
					...commit.config,
					items: {
						...Object.fromEntries(commit.config.itemById),
						[item.uid]: item,
					},
				}),
			});
		});
		const saved = await Effect.runPromise(
			saveFx({
				config: prepareGameConfigFn(editorTestPayload.config),
				expectedRevision: 1,
				projectId: "project",
				item,
			})
				.pipe(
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
				)
				.pipe(
					Effect.provideService(ProjectRepository, fixture.repository),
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
					Effect.provideService(AtomRegistry.AtomRegistry, fixture.registry),
					Effect.provideService(
						ProjectWriteAdmission,
						Effect.runSync(createProjectWriteAdmissionFx),
					),
				),
		);
		expect(saved).toEqual(item);
		expect(
			diagnostics.records.find((record) => record.event === "item-save-committed")?.data,
		).toMatchObject({
			previousRevision: 1,
			committedRevision: 2,
			committedItemUid: "new-item",
		});
		expect(
			diagnostics.records.find((record) => record.event === "item-save-published"),
		).toMatchObject({
			level: "warning",
			data: {
				itemUid: "new-item",
				committedRevision: 2,
				visibleRevision: 0,
				visibleItemUid: null,
			},
		});
	});
	it("validates, commits and publishes one explicit item save", async () => {
		const fixture = createFixture();
		const resources = editorTestResources;
		const projectAtom = EditorProjectAtom("project");
		fixture.registry.mount(projectAtom);
		fixture.registry.set(projectAtom, {
			project: {
				...createProject(),
				resources,
			},
		});
		const item = {
			...editorTestPayload.config.items.water,
			title: "Edited water",
		};
		const saved = await Effect.runPromise(
			saveFx({
				config: prepareGameConfigFn(editorTestPayload.config),
				expectedRevision: 0,
				projectId: "project",
				item,
			})
				.pipe(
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
				)
				.pipe(
					Effect.provideService(ProjectRepository, fixture.repository),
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
					Effect.provideService(AtomRegistry.AtomRegistry, fixture.registry),
					Effect.provideService(
						ProjectWriteAdmission,
						Effect.runSync(createProjectWriteAdmissionFx),
					),
				),
		);

		expect(saved).toEqual(item);
		expect(fixture.upsertItemFx).toHaveBeenCalledWith({
			expectedRevision: 0,
			projectId: "project",
			item,
		});
		expect(fixture.registry.get(projectAtom)?.revision).toBe(1);
		expect(fixture.registry.get(projectAtom)?.resources).toBe(resources);
	});

	it("changes title without rewriting references", async () => {
		const fixture = createFixture();
		const projectAtom = EditorProjectAtom("project");
		fixture.registry.mount(projectAtom);
		fixture.registry.set(projectAtom, {
			project: createProject(),
		});
		const saved = await Effect.runPromise(
			saveFx({
				config: prepareGameConfigFn(editorTestPayload.config),
				expectedRevision: 0,
				projectId: "project",
				item: {
					...editorTestPayload.config.items.water,
					title: "Fresh Water",
				},
			})
				.pipe(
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
				)
				.pipe(
					Effect.provideService(ProjectRepository, fixture.repository),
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
					Effect.provideService(AtomRegistry.AtomRegistry, fixture.registry),
					Effect.provideService(
						ProjectWriteAdmission,
						Effect.runSync(createProjectWriteAdmissionFx),
					),
				),
		);

		expect(fixture.replaceConfigFx).not.toHaveBeenCalled();
		expect(fixture.upsertItemFx).toHaveBeenCalledWith(
			expect.objectContaining({
				expectedRevision: 0,
				projectId: "project",
			}),
		);
		expect(saved).toMatchObject({
			title: "Fresh Water",
		});
		expect(fixture.registry.get(projectAtom)?.config.templates![0]!.board[0]?.itemUid).toBe(
			"water",
		);
	});

	it("rejects an invalid item before repository admission", async () => {
		const fixture = createFixture();
		await expect(
			Effect.runPromise(
				saveFx({
					config: prepareGameConfigFn(editorTestPayload.config),
					expectedRevision: 0,
					projectId: "project",
					item: {
						...editorTestPayload.config.items.water,
						uid: "",
					},
				})
					.pipe(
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
					)
					.pipe(
						Effect.provideService(ProjectRepository, fixture.repository),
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
						Effect.provideService(AtomRegistry.AtomRegistry, fixture.registry),
						Effect.provideService(
							ProjectWriteAdmission,
							Effect.runSync(createProjectWriteAdmissionFx),
						),
					),
			),
		).rejects.toThrow("does not satisfy");
		expect(fixture.upsertItemFx).not.toHaveBeenCalled();
		expect(diagnostics.records.map((record) => record.event)).toEqual([
			"item-save-started",
			"item-save-failed",
		]);
		expect(diagnostics.records.at(-1)?.data?.cause).toContain("does not satisfy");
	});
});
