import { createElectronEditorResourceOptimizationFx } from "~/resource-authoring/fx/createElectronEditorResourceOptimizationFx";
import { parseVersionFn } from "~/game-version/fn/parseVersionFn";

import { Cause, Effect, Exit, Option } from "effect";
import { describe, expect, it, vi } from "vitest";

import type { SerakkiElectronApi } from "~electron/contract/SerakkiElectronApi";
import type { EditorProjectTransport } from "~electron/contract/editor/EditorProjectTransport";
import { createElectronProjectRepositoryFx } from "~/project-authoring/fx/createElectronProjectRepositoryFx";
import { createProjectWriteAdmissionFx } from "~/project-authoring/fx/createProjectWriteAdmissionFx";
import { ProjectRepositoryError } from "~/project-authoring/error/ProjectRepositoryError";
import { ProjectWriteAdmission } from "~/project-authoring/service/ProjectWriteAdmission";
import {
	editorTestResources,
	editorTestPayload,
} from "~test/project-authoring/support/editorTestPayload";

const success = <Value>(value: Value): EditorProjectTransport.Result<Value> => ({
	type: "success",
	value,
});

const descriptor: EditorProjectTransport.Descriptor = {
	projectId: "project-one",
	title: editorTestPayload.config.meta.title,
	version: parseVersionFn(editorTestPayload.version),
	createdAtMs: 10,
	updatedAtMs: 11,
};

const commit: EditorProjectTransport.Commit = {
	...descriptor,
	previousRevision: 1,
	revision: 2,
	config: editorTestPayload.config,
};

const project: EditorProjectTransport.Project = {
	...descriptor,
	revision: commit.revision,
	config: commit.config,
	resources: editorTestResources,
};

const createEditorApi = () => {
	const editor: SerakkiElectronApi.Api["editor"] = {
		saveBuildVersionFn: vi.fn(async ({ version }) => success(version)),
		buildProjectFn: vi.fn(async () => {
			throw new Error("Unexpected build.");
		}),
		saveProjectBuildFn: vi.fn(async () => {
			throw new Error("Unexpected build save.");
		}),
		statusFn: vi.fn(async () => ({
			type: "ready" as const,
		})),
		awaitIdleFn: vi.fn(async () => success(undefined)),
		createProjectFn: vi.fn(async () => success(project)),
		createNoteFn: vi.fn(async ({ projectId, content, itemUids, resourceUids }) =>
			success({
				noteId: "note-one",
				projectId,
				content,
				itemUids,
				resourceUids,
				createdAtMs: 12,
				updatedAtMs: 12,
			}),
		),
		deleteProjectFn: vi.fn(async () => success(undefined)),
		deleteNoteFn: vi.fn(async () => success(undefined)),
		deleteItemFn: vi.fn(async () => success(commit)),
		saveResourceMetadataFn: vi.fn(async () => success(project)),
		deleteResourceFn: vi.fn(async () => success(project)),
		optimizeResourcesFn: vi.fn(async () =>
			success({
				optimizedResourceCount: 0,
				originalBytes: 0,
				optimizedBytes: 0,
				processedResourceCount: 1,
				project,
			}),
		),
		exportJsonDirectoryFn: vi.fn(async () => success(null)),
		importJsonDirectoryFn: vi.fn(async () => success(descriptor)),
		importResourcesFn: vi.fn(async () =>
			success({
				project,
				resourceUids: [],
			}),
		),
		listProjectsFn: vi.fn(async () =>
			success([
				{
					type: "valid" as const,
					ownership: "external" as const,
					project: descriptor,
				},
			]),
		),
		listNotesFn: vi.fn(async () => success([])),
		dismissInvalidProjectFn: vi.fn(async () => success(undefined)),
		openProjectDirectoryFn: vi.fn(async () => success(undefined)),
		readProjectFn: vi.fn(async () => success(project)),
		refreshProjectFn: vi.fn(async () => success(project)),
		onProjectChangedFn: vi.fn(() => () => undefined),
		onOptimizeResourcesProgressFn: vi.fn(() => () => undefined),
		replaceConfigFn: vi.fn(async () => success(commit)),
		replaceResourceFn: vi.fn(async () => success(project)),
		upsertItemFn: vi.fn(async () => success(commit)),
		updateNoteFn: vi.fn(async ({ projectId, noteId, content, itemUids, resourceUids }) =>
			success({
				noteId,
				projectId,
				content,
				itemUids,
				resourceUids,
				createdAtMs: 12,
				updatedAtMs: 13,
			}),
		),
	};
	return editor;
};

const readTypedFailure = async <Value>(effect: Effect.Effect<Value, ProjectRepositoryError>) => {
	const exit = await Effect.runPromiseExit(effect);
	expect(Exit.isFailure(exit)).toBe(true);
	if (Exit.isSuccess(exit)) throw new Error("Expected editor repository failure.");
	expect(Cause.hasDies(exit.cause)).toBe(false);
	const failure = Cause.findErrorOption(exit.cause);
	expect(Option.isSome(failure)).toBe(true);
	if (Option.isNone(failure)) throw new Error("Expected typed editor repository failure.");
	expect(failure.value).toBeInstanceOf(ProjectRepositoryError);
	if (!(failure.value instanceof ProjectRepositoryError))
		throw new Error("Expected a project repository error.");
	return failure.value;
};

const createRepository = (editor: SerakkiElectronApi.Api["editor"]) => {
	const admission = Effect.runSync(createProjectWriteAdmissionFx);
	return {
		admission,
		repository: Effect.runSync(
			createElectronProjectRepositoryFx(() => editor).pipe(
				Effect.provideService(ProjectWriteAdmission, admission),
			),
		),
	};
};

describe("createElectronProjectRepositoryFx", () => {
	it("admits audio metadata saves only outside project replacement and preserves returned names", async () => {
		const editor = createEditorApi();
		const { repository, admission } = createRepository(editor);
		const request = {
			projectId: project.projectId,
			expectedRevision: project.revision,
			resourceUid: "track",
			title: "Dusty Plains",
		};
		vi.mocked(editor.saveResourceMetadataFn).mockResolvedValue(
			success({
				...project,
				resources: [
					{
						uid: "track",
						type: "music",
						title: "Dusty Plains",
						size: 10,
						version: "audio-version",
					},
				],
			}),
		);
		const release = await Effect.runPromise(
			admission.acquireReplacementFx("refresh-project", () => false),
		);
		const failure = await readTypedFailure(repository.saveResourceMetadataFx(request));
		expect(failure.operation).toBe("save-resource-metadata");
		expect(editor.saveResourceMetadataFn).not.toHaveBeenCalled();
		await Effect.runPromise(release);
		const saved = await Effect.runPromise(repository.saveResourceMetadataFx(request));
		expect(editor.saveResourceMetadataFn).toHaveBeenCalledExactlyOnceWith(request);
		expect(saved.resources[0]).toMatchObject({
			uid: "track",
			title: "Dusty Plains",
			version: "audio-version",
		});
	});

	it("creates a fresh project over IPC using only its ID", async () => {
		const editor = createEditorApi();
		const { repository } = createRepository(editor);

		await Effect.runPromise(
			repository.createProjectFx({
				version: parseVersionFn(editorTestPayload.version),
				config: editorTestPayload.config,
				resources: editorTestPayload.resources,
			}),
		);

		expect(editor.createProjectFn).toHaveBeenCalledExactlyOnceWith(
			editorTestPayload.config.meta.id,
		);
	});

	it("preserves a stable server failure envelope as one typed repository failure", async () => {
		const editor = createEditorApi();
		vi.mocked(editor.listProjectsFn).mockResolvedValueOnce({
			type: "failure",
			error: {
				operation: "list-projects",
				message: "The editor service is unavailable.",
			},
		});
		const { repository } = createRepository(editor);

		const failure = await readTypedFailure(repository.listProjectsFx);

		expect(failure).toEqual(
			new ProjectRepositoryError({
				operation: "list-projects",
				message: "The editor service is unavailable.",
			}),
		);
	});

	it("rejects malformed result envelopes as typed boundary failures", async () => {
		const editor = createEditorApi();
		const invalidEnvelope = {
			type: "invalid-envelope",
			// biome-ignore lint/nursery/noUnsafeTypeAssertion: This intentionally malformed IPC envelope tests the boundary's runtime rejection.
		} as never;
		vi.mocked(editor.listProjectsFn).mockResolvedValueOnce(invalidEnvelope);
		const { repository } = createRepository(editor);

		const envelopeFailure = await readTypedFailure(repository.listProjectsFx);

		expect(envelopeFailure).toMatchObject({
			operation: "list-projects",
			message: "The editor IPC response is invalid.",
		});
	});

	it("preserves a main-process invalid request as a typed repository failure", async () => {
		const editor = createEditorApi();
		vi.mocked(editor.readProjectFn).mockResolvedValueOnce({
			type: "failure",
			error: {
				operation: "read-project",
				message: "The editor project request is invalid.",
			},
		});
		const { repository } = createRepository(editor);

		const failure = await readTypedFailure(repository.readProjectFx(""));

		expect(failure.operation).toBe("read-project");
		expect(failure.message).toBe("The editor project request is invalid.");
		expect(editor.readProjectFn).toHaveBeenCalledWith("");
	});

	it.each([
		{
			reason: "display metadata drift",
			patch: {
				title: "Metadata drift",
			},
		},
		{
			reason: "reversed timestamps",
			patch: {
				updatedAtMs: descriptor.createdAtMs - 1,
			},
		},
		{
			reason: "unknown envelope data",
			patch: {
				unexpected: "must not be stripped",
			},
		},
		{
			reason: "invalid revision",
			patch: {
				revision: -1,
			},
		},
		{
			reason: "invalid version",
			patch: {
				version: {
					major: -1,
					minor: 0,
				},
			},
		},
		{
			reason: "invalid nested Item",
			patch: {
				config: {
					...editorTestPayload.config,
					items: {
						water: {
							...editorTestPayload.config.items.water,
							title: "",
						},
					},
				},
			},
		},
		{
			reason: "unknown config data",
			patch: {
				config: {
					...editorTestPayload.config,
					unexpected: true,
				},
			},
		},
	])("rejects $reason in both project reads and commits as typed failures", async ({ patch }) => {
		const editor = createEditorApi();
		vi.mocked(editor.readProjectFn).mockResolvedValueOnce(
			success({
				...project,
				...patch,
			}),
		);
		vi.mocked(editor.upsertItemFn).mockResolvedValueOnce(
			success({
				...commit,
				...patch,
			}),
		);
		const { repository } = createRepository(editor);

		const projectFailure = await readTypedFailure(repository.readProjectFx(project.projectId));
		const commitFailure = await readTypedFailure(
			repository.upsertItemFx({
				projectId: project.projectId,
				expectedRevision: commit.previousRevision,
				item: editorTestPayload.config.items.water,
			}),
		);

		expect(projectFailure).toMatchObject({
			operation: "read-project",
			message: "The editor IPC response is invalid.",
		});
		expect(commitFailure).toMatchObject({
			operation: "upsert-item",
			message: "The editor IPC response is invalid.",
		});
	});

	it("rejects commits that do not advance their previous revision", async () => {
		const editor = createEditorApi();
		vi.mocked(editor.upsertItemFn).mockResolvedValueOnce(
			success({
				...commit,
				previousRevision: commit.revision,
			}),
		);
		const { repository } = createRepository(editor);
		const failure = await readTypedFailure(
			repository.upsertItemFx({
				projectId: project.projectId,
				expectedRevision: commit.previousRevision,
				item: editorTestPayload.config.items.water,
			}),
		);
		expect(failure).toMatchObject({
			operation: "upsert-item",
			message: "The editor IPC response is invalid.",
		});
	});

	it("rejects malformed resource metadata before exposing the project", async () => {
		const editor = createEditorApi();
		vi.mocked(editor.readProjectFn).mockResolvedValueOnce(
			success({
				...project,
				resources: editorTestResources.map((resource) => ({
					...resource,
					size: -1,
				})),
			}),
		);
		const { repository } = createRepository(editor);
		const failure = await readTypedFailure(repository.readProjectFx(project.projectId));
		expect(failure).toMatchObject({
			operation: "read-project",
			message: "The editor IPC response is invalid.",
		});
	});

	it("admits readable maximum Note dates and rejects unusable IPC timestamps before renderer projection", async () => {
		const editor = createEditorApi();
		const note = {
			noteId: "note-one",
			projectId: "project-one",
			content: "Maximum date",
			itemUids: [],
			resourceUids: [],
			createdAtMs: 1,
			updatedAtMs: 8_640_000_000_000_000,
		};
		vi.mocked(editor.listNotesFn)
			.mockResolvedValueOnce(
				success([
					{
						...note,
						updatedAtMs: note.updatedAtMs + 1,
					},
				]),
			)
			.mockResolvedValueOnce(
				success([
					note,
				]),
			);
		const { repository } = createRepository(editor);
		const failure = await readTypedFailure(repository.listNotesFx(note.projectId));
		expect(failure).toMatchObject({
			operation: "list-notes",
			message: "The editor IPC response is invalid.",
		});
		const notes = await Effect.runPromise(repository.listNotesFx(note.projectId));
		expect(notes).toEqual([
			note,
		]);
		expect(new Date(notes[0]!.updatedAtMs).toISOString()).toBe("+275760-09-13T00:00:00.000Z");
	});

	it("rejects note responses that escape the requested project or note identity", async () => {
		const editor = createEditorApi();
		vi.mocked(editor.listNotesFn).mockResolvedValueOnce(
			success([
				{
					noteId: "foreign-note",
					projectId: "another-project",
					content: "Foreign",
					itemUids: [],
					resourceUids: [],
					createdAtMs: 1,
					updatedAtMs: 1,
				},
			]),
		);
		vi.mocked(editor.updateNoteFn).mockResolvedValueOnce(
			success({
				noteId: "another-note",
				projectId: "project-one",
				content: "Wrong identity",
				itemUids: [],
				resourceUids: [],
				createdAtMs: 1,
				updatedAtMs: 2,
			}),
		);
		const { repository } = createRepository(editor);

		const listFailure = await readTypedFailure(repository.listNotesFx("project-one"));
		const updateFailure = await readTypedFailure(
			repository.updateNoteFx({
				itemUids: [],
				resourceUids: [],
				projectId: "project-one",
				noteId: "note-one",
				expectedUpdatedAtMs: 1,
				content: "Updated",
			}),
		);

		expect(listFailure).toMatchObject({
			operation: "list-notes",
			message: "The editor IPC response is invalid.",
		});
		expect(updateFailure).toMatchObject({
			operation: "update-note",
			message: "The editor IPC response is invalid.",
		});
	});

	it("forwards matching resource optimization progress and releases the listener", async () => {
		const editor = createEditorApi();
		const { admission } = createRepository(editor);
		const optimizer = Effect.runSync(
			createElectronEditorResourceOptimizationFx(() => editor).pipe(
				Effect.provideService(ProjectWriteAdmission, admission),
			),
		);
		const onProgressFn = vi.fn();
		const unsubscribeFn = vi.fn();
		let reportProgressFn:
			| Parameters<SerakkiElectronApi.Api["editor"]["onOptimizeResourcesProgressFn"]>[0]
			| undefined;
		vi.mocked(editor.onOptimizeResourcesProgressFn).mockImplementation((listenerFn) => {
			reportProgressFn = listenerFn;
			return unsubscribeFn;
		});
		vi.mocked(editor.optimizeResourcesFn).mockImplementation(async (request) => {
			reportProgressFn?.({
				completedResourceCount: 1,
				expectedRevision: request.expectedRevision,
				phase: "optimizing",
				projectId: request.projectId,
				totalResourceCount: 2,
			});
			reportProgressFn?.({
				completedResourceCount: 9,
				expectedRevision: request.expectedRevision,
				phase: "optimizing",
				projectId: "another-project",
				totalResourceCount: 9,
			});
			return success({
				optimizedResourceCount: 0,
				originalBytes: 0,
				optimizedBytes: 0,
				processedResourceCount: 2,
				project,
			});
		});

		await Effect.runPromise(
			optimizer.optimizeResourcesFx({
				expectedRevision: project.revision,
				onProgressFn,
				projectId: project.projectId,
				resourceUids: [
					"hero",
					"item-water",
				],
				type: "sfx",
			}),
		);

		expect(onProgressFn).toHaveBeenCalledExactlyOnceWith({
			completedResourceCount: 1,
			phase: "optimizing",
			totalResourceCount: 2,
		});
		expect(unsubscribeFn).toHaveBeenCalledOnce();
	});
});
