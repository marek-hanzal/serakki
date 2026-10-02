import { ProjectResourceUrls } from "~/project-resource/service/ProjectResourceUrls";
import { createElectronProjectResourceUrlsFx } from "~/project-resource/fx/createElectronProjectResourceUrlsFx";
import { ApplicationDiagnostics } from "~/application-diagnostics/service/ApplicationDiagnostics";
import { createElectronApplicationDiagnosticsFx } from "~/application-diagnostics/fx/createElectronApplicationDiagnosticsFx";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { scheduleTask } from "@effect/atom-react";
import { Effect } from "effect";
import { EditorBoardGameResource } from "~/editor-board/service/EditorBoardGameResource";
import { createEditorBoardGameResourceFx } from "~/editor-board/fx/createEditorBoardGameResourceFx";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";
import { expect, it, vi } from "vitest";

import { EditorProjectAtom } from "~/authoring-session/atom/EditorProjectAtom";
import { EditorResourceSourcePath } from "~/resource-authoring/service/EditorResourceSourcePath";
import { createElectronEditorResourceSourcePathFx } from "~/resource-authoring/fx/createElectronEditorResourceSourcePathFx";
import { editEditorVisualFx } from "~/resource-authoring/fx/editEditorVisualFx";
import { createProjectWriteAdmissionFx } from "~/project-authoring/fx/createProjectWriteAdmissionFx";
import {
	ProjectRepository,
	type ProjectRepositoryService,
} from "~/project-authoring/service/ProjectRepository";
import { ProjectWriteAdmission } from "~/project-authoring/service/ProjectWriteAdmission";
import {
	editorTestConfig,
	editorTestResources,
} from "~test/project-authoring/support/editorTestPayload";
import { UnusedEditorProjectRepository } from "~test/support/UnusedEditorProjectRepository";

it("commits an Image title and native-aspect PNG together while preserving the canonical UID and revision", async () => {
	const project = {
		projectId: "project",
		title: "Project",
		version: {
			major: 1,
			minor: 0,
		},
		createdAtMs: 1,
		updatedAtMs: 2,
		revision: 3,
		config: prepareGameConfigFn(editorTestConfig),
		resources: editorTestResources,
	};
	const registry = AtomRegistry.make({
		scheduleTask,
	});
	const projectAtom = EditorProjectAtom(project.projectId);
	registry.mount(projectAtom);
	registry.set(projectAtom, {
		project,
	});
	const bitmap = {
		width: 1200,
		height: 600,
		close: vi.fn(),
	} satisfies ImageBitmap;
	vi.stubGlobal(
		"createImageBitmap",
		vi.fn(async () => bitmap),
	);
	vi.stubGlobal("window", {
		serakki: {
			file: {
				readPathFn: () => "/tmp/replacement.png",
			},
		},
	});
	const file = new File(
		[
			"png",
		],
		"replacement.png",
		{
			type: "image/png",
		},
	);
	const replaceResourceFx = vi.fn<ProjectRepositoryService["replaceResourceFx"]>(() =>
		Effect.succeed({
			...project,
			revision: 4,
		}),
	);
	const repository: ProjectRepositoryService = {
		...UnusedEditorProjectRepository,
		awaitIdleFx: Effect.void,
		createProjectFx: () => Effect.die("Unexpected create."),
		deleteItemFx: () => Effect.die("Unexpected item delete."),
		listProjectsFx: Effect.die("Unexpected list."),
		readProjectFx: () => Effect.succeed(project),
		replaceConfigFx: () => Effect.die("Unexpected config save."),
		replaceResourceFx,
		upsertItemFx: () => Effect.die("Unexpected item save."),
	};
	try {
		await Effect.runPromise(
			editEditorVisualFx({
				expectedRevision: project.revision,
				type: "image",
				file,
				projectId: project.projectId,
				resourceUid: "hero",
				title: "New hero",
			}).pipe(
				Effect.provideService(ProjectRepository, repository),
				Effect.provideService(
					EditorBoardGameResource,
					Effect.runSync(
						createEditorBoardGameResourceFx().pipe(
							Effect.provideService(
								ProjectResourceUrls,
								Effect.runSync(createElectronProjectResourceUrlsFx()),
							),
							Effect.provideService(
								ApplicationDiagnostics,
								Effect.runSync(
									createElectronApplicationDiagnosticsFx(() =>
										typeof window === "undefined"
											? undefined
											: window.serakki?.diagnostics,
									),
								),
							),
						),
					),
				),
				Effect.provideService(AtomRegistry.AtomRegistry, registry),
				Effect.provideService(
					EditorResourceSourcePath,
					Effect.runSync(
						createElectronEditorResourceSourcePathFx(() => window.serakki.file),
					),
				),
				Effect.provideService(
					ProjectWriteAdmission,
					Effect.runSync(createProjectWriteAdmissionFx),
				),
			),
		);
		expect(replaceResourceFx).toHaveBeenCalledWith({
			resourceUid: "hero",
			expectedRevision: 3,
			projectId: "project",
			resource: {
				uid: "hero",
				type: "image",
				size: file.size,
				path: "/tmp/replacement.png",
				title: "New hero",
			},
		});
		expect(registry.get(projectAtom)?.revision).toBe(4);
		expect(bitmap.close).toHaveBeenCalledOnce();
	} finally {
		registry.dispose();
		vi.unstubAllGlobals();
	}
});
