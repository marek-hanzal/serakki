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
import { ProjectRepository } from "~/project-authoring/service/ProjectRepository";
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
	const upsertItemFx = vi.fn<ProjectRepository.Service["upsertItemFx"]>(({ item }) => {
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
	const replaceConfigFx = vi.fn<ProjectRepository.Service["replaceConfigFx"]>(({ config }) => {
		const { resources: _resources, ...commit } = createProject(1);
		return Effect.succeed({
			...commit,
			previousRevision: 0,
			config: prepareGameConfigFn(config),
		});
	});
	const repository: ProjectRepository.Service = {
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
});
